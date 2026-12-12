"""Analiza pe video: detectează persoanele și le numără pe zone.

Nu salvează video și nu identifică pe nimeni. Păstrează doar câte persoane sunt în fiecare zonă.
Pentru pagina web scrie:
  - web/data/live_counts.json: numărătorile de acum și istoricul ultimelor minute
  - web/data/live_frame.jpg: o imagine mică și ESTOMPATĂ, cu un punct pe fiecare persoană (fără fețe)

Detector:
  - YOLO (Ultralytics), dacă e instalat: mai precis (pip install ultralytics, descărcare mare)
  - altfel detectorul de persoane inclus în OpenCV (HOG): merge fără internet și fără descărcări,
    bun pentru oameni văzuți din lateral
  - "sus": pentru camere montate sus, care filmează mulțimea de deasupra. Desparte oamenii de
    podea (culoare și contrast) și estimează câte persoane are fiecare grup după mărimea lui.
    Mărimea unei persoane se dă în zones.json ("person_size", ca parte din lățimea cadrului).
  - "densitate": pentru mulțimi dense (mii de oameni, filmate de sus). Nu numără oamenii unul câte unul,
    ci găsește suprafața acoperită de mulțime (textura măruntă a capetelor) și o împarte la locul unei persoane.
    E o estimare, ca la numărătorile oficiale ale mulțimilor.

Exemple:
  python detect.py --source video/demo.mp4
  python detect.py --source 0              # webcam / cameră USB
  python detect.py --source video/demo.mp4 --detector hog --no-preview
"""
import argparse
import json
import os
import subprocess
import sys
import time
import unicodedata
from collections import deque

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WEB_DATA = os.path.join(HERE, "..", "web", "data")


def _write_atomic(path, payload):
    """Scrie întâi un fișier temporar, apoi îl pune în locul celui vechi: pagina nu citește niciodată o jumătate.
    Pe Windows, înlocuirea poate eșua cât timp serverul paginii citește fișierul: mai încercăm de câteva ori,
    apoi sărim cadrul acesta (următorul vine într-o secundă), fără să oprim analiza."""
    tmp = path + ".tmp"
    for i in range(5):
        try:
            with open(tmp, "wb") as f:
                f.write(payload)
            os.replace(tmp, path)
            return True
        except OSError:
            time.sleep(0.02 * (i + 1))
    return False


def write_atomic_json(path, data):
    return _write_atomic(path, json.dumps(data, ensure_ascii=False).encode("utf-8"))


def encode_jpg(img, quality=78):
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, quality])
    return buf.tobytes() if ok else None


class Detector:
    def __init__(self, kind, model, conf, person_size=0.075, cfg=None):
        self.conf = conf
        self.cfg = cfg or {}
        self._roi = None
        self.person_size = person_size
        self.heat = None  # masca mulțimii (doar pentru "densitate"), pentru imaginea din pagină
        self.kind = kind
        self.yolo = None
        if kind in ("auto", "yolo"):
            try:
                from ultralytics import YOLO
                self.yolo = YOLO(model)
                self.kind = "yolo"
            except Exception as e:  # nu e instalat sau nu se poate descărca modelul
                if kind == "yolo":
                    raise SystemExit(f"YOLO nu merge: {e}")
                self.kind = "hog"
        if self.kind in ("sus", "densitate"):
            return
        if self.kind == "hog":
            if not hasattr(cv2, "HOGDescriptor"):
                raise SystemExit(
                    f"OpenCV {cv2.__version__} nu are detectorul de persoane (HOG). "
                    "Instalează versiunea 4: py -m pip install \"opencv-python>=4.8,<5\""
                )
            self.hog = cv2.HOGDescriptor()
            self.hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())

    def feet(self, frame):
        """Întoarce punctul de la picioarele fiecărei persoane (x, y), în coordonatele cadrului."""
        if self.kind == "yolo":
            result = self.yolo(frame, classes=[0], conf=self.conf, verbose=False)[0]
            return [(float((b[0] + b[2]) / 2), float(b[3])) for b in result.boxes.xyxy.cpu().numpy()]
        if self.kind == "sus":
            return self.feet_overhead(frame)
        if self.kind == "densitate":
            return self.feet_density(frame)
        h, w = frame.shape[:2]
        scale = 800 / w if w > 800 else 1.0
        small = cv2.resize(frame, (int(w * scale), int(h * scale))) if scale != 1.0 else frame
        rects, weights = self.hog.detectMultiScale(small, winStride=(8, 8), padding=(8, 8), scale=1.05)
        pts = []
        for (x, y, rw, rh), wt in zip(rects, np.ravel(weights) if len(rects) else []):
            if wt < 0.3:
                continue
            pts.append(((x + rw / 2) / scale, (y + rh) / scale))
        return pts


    def feet_overhead(self, frame):
        """Camere de sus: oamenii sunt pete colorate sau închise pe o podea mai uniformă."""
        h, w = frame.shape[:2]
        s = 480 / w
        im = cv2.resize(frame, (480, int(h * s)))
        gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
        sat = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)[..., 1]
        floor = cv2.GaussianBlur(gray, (0, 0), 25)  # luminozitatea locală a podelei
        dark = cv2.subtract(floor, gray) > 45
        mask = ((sat > 70) | dark).astype(np.uint8) * 255
        ps = self.person_size * 480  # lățimea unei persoane, în pixeli
        k_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (max(3, int(ps * 0.22)),) * 2)
        k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (max(3, int(ps * 0.35)),) * 2)
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k_open)  # scoate balustrade și umbre subțiri
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k_close)
        n, labels, stats, cents = cv2.connectedComponentsWithStats(mask)
        typical = ps * ps * 0.55
        pts = []
        crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 10, 1.0)
        for i in range(1, n):
            area = stats[i, cv2.CC_STAT_AREA]
            if area < typical * 0.25:
                continue
            people = max(1, round(area / typical))
            if people == 1:
                pts.append((cents[i][0] / s, cents[i][1] / s))
                continue
            # Un grup de mai mulți oameni: împărțim pata în tot atâtea bucăți (k-means pe pixelii ei)
            x0, y0, bw, bh = stats[i, :4]
            ys, xs = np.nonzero(labels[y0:y0 + bh, x0:x0 + bw] == i)
            sample = np.column_stack([xs + x0, ys + y0]).astype(np.float32)[:: max(1, len(xs) // 600)]
            k = min(people, len(sample))
            _, _, centers = cv2.kmeans(sample, k, None, crit, 1, cv2.KMEANS_PP_CENTERS)
            pts.extend((float(cx) / s, float(cy) / s) for cx, cy in centers)
        return pts


    def feet_density(self, frame):
        """Mulțimi dense: suprafața cu textură măruntă (capete, umeri) împărțită la locul unei persoane."""
        h, w = frame.shape[:2]
        W = 640
        s = W / w
        im = cv2.resize(frame, (W, int(h * s)), interpolation=cv2.INTER_AREA)
        g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
        if self.cfg.get("clahe"):  # scene întunecate (concert în sală): contrast local mai mare
            g = cv2.createCLAHE(3.0, (8, 8)).apply(g)
        g = g.astype(np.float32)
        mu = cv2.blur(g, (3, 3))
        sd = np.sqrt(np.maximum(cv2.blur(g * g, (3, 3)) - mu * mu, 0))
        tex = cv2.blur(sd, (9, 9))  # cât de „mărunt” e cadrul în jurul fiecărui punct
        hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
        green = (hsv[..., 0] > 30) & (hsv[..., 0] < 90) & (hsv[..., 1] > 60)  # vegetația nu e mulțime
        mask = ((tex > self.cfg.get("texture", 18)) & ~green).astype(np.uint8) * 255
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        roi = self.roi_mask(mask.shape)
        if roi is not None:
            mask &= roi
        self.heat = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
        # Un punct pe fiecare loc de persoană din mulțime: o grilă cu pasul cât o persoană.
        # Filmat din lateral, oamenii din spate (sus în cadru) sunt mai mici: pasul crește spre partea de jos.
        far = self.cfg.get("person_size_far", self.person_size)
        near = self.cfg.get("person_size_near", self.person_size)
        H = mask.shape[0]
        rows = np.nonzero(mask.any(axis=1))[0]
        top, bottom = (rows[0], rows[-1] + 1) if len(rows) else (0, H)
        pts, y = [], float(top)
        while y < bottom:
            f = (y - top) / max(1, bottom - top)  # 0 = cel mai departe, 1 = cel mai aproape
            step = max(2.0, (far + (near - far) * f) * W)
            row = int(y + step / 2)
            if row >= bottom:
                break
            xs = np.nonzero(mask[row, ::max(1, int(step))])[0]
            pts.extend(((x * int(step) + step / 2) / s, row / s) for x in xs)
            y += step
        return pts

    def roi_mask(self, shape):
        """Zona în care se caută mulțimea (ex. fără tavan și scenă), din "roi" în cameras.json."""
        poly = self.cfg.get("roi")
        if not poly:
            return None
        if self._roi is None or self._roi.shape != shape:
            h, w = shape
            self._roi = np.zeros(shape, np.uint8)
            cv2.fillPoly(self._roi, [np.array([[int(x * w), int(y * h)] for x, y in poly], np.int32)], 255)
        return self._roi

# Culorile din imagine (BGR), pe paleta Noapte a paginii: roz #ff4fa3 pentru oameni și mulțime, alb pentru zone.
PINK = (163, 79, 255)
WHITE = (246, 244, 244)


def privacy_frame(frame, zones, feet, width=640, heat=None, blur=None):
    """Imagine mică și ușor estompată: se văd siluetele și câte un punct pe persoană, nu fețele."""
    h, w = frame.shape[:2]
    s = width / w
    small = cv2.resize(frame, (width, int(h * s)), interpolation=cv2.INTER_AREA)
    # Estompare ușoară (fețele nu se recunosc, siluetele se văd) și puțin mai întunecat, ca punctele să iasă în evidență.
    sigma = (blur if blur is not None else 2.9) * width / 640
    soft = cv2.GaussianBlur(small, (0, 0), max(0.6, sigma))
    soft = cv2.convertScaleAbs(soft, alpha=0.8, beta=0)
    overlay = soft.copy()
    for z in zones:
        pts = (z["pts"] * s).astype(np.int32)
        cv2.polylines(overlay, [pts], True, WHITE, 1, cv2.LINE_AA)
    soft = cv2.addWeighted(overlay, 0.6, soft, 0.4, 0)
    for z in zones:
        x, y = (z["pts"] * s).astype(np.int32).min(axis=0)
        label = unicodedata.normalize("NFKD", z["name"]).encode("ascii", "ignore").decode() or z["key"]
        cv2.putText(soft, label, (int(x) + 8, int(y) + 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(soft, label, (int(x) + 8, int(y) + 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, WHITE, 1, cv2.LINE_AA)
    if heat is not None:  # mulțime densă: zona ocupată ușor colorată și conturată, restul imaginii normal
        m = cv2.resize(heat, (soft.shape[1], soft.shape[0]), interpolation=cv2.INTER_NEAREST)
        tint = soft.copy()
        on = m > 0
        tint[on] = (0.72 * tint[on] + 0.28 * np.array(PINK)).astype(np.uint8)
        contours, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        contours = [c for c in contours if cv2.contourArea(c) > m.size * 0.002]
        cv2.drawContours(tint, contours, -1, PINK, 2, cv2.LINE_AA)
        return tint
    r = max(4, int(width / 100))
    for x, y in feet:
        c = (int(x * s), int(y * s))
        cv2.circle(soft, c, r, PINK, -1, cv2.LINE_AA)
        cv2.circle(soft, c, r, WHITE, 1, cv2.LINE_AA)
    return soft


# Cât de mulți oameni încap credibil pe un metru pătrat în picioare. Peste 5/m² e deja periculos
# (G. Keith Still, „crowd density”), deci o estimare mai mare e o greșeală a detectorului, nu o mulțime.
MAX_PER_M2 = 5.0
RETRY_SECONDS = 10  # o cameră lipsă sau oprită e căutată din nou la atâtea secunde


def resolve_source(source, base_dir):
    """0, 1, ... = cameră; un link (rtsp/http) rămâne așa; o cale relativă e față de fișierul cu camere."""
    s = str(source).strip().strip('"')
    if s.isdigit():
        return int(s)
    if "://" in s or os.path.isabs(s):
        return s
    return os.path.normpath(os.path.join(base_dir, s))


def source_label(source):
    return f"camera {source}" if isinstance(source, int) else os.path.basename(str(source)) or str(source)


class Camera:
    """O sursă video cu zonele și detectorul ei. Video-urile se reiau de la capăt, pentru demo.

    Starea camerei: "ok" (trimite cadre), "lipsa" (clipul sau camera nu se găsesc pe laptop),
    "oprita" (a mers, apoi nu mai dă cadre). În ultimele două cazuri o căutăm din nou la RETRY_SECONDS,
    fără să oprim celelalte camere."""

    def __init__(self, cid, name, source, zcfg, detector, model, conf, smooth=2.0):
        self.id, self.name, self.cfg = cid, name, zcfg
        self.source = source
        self.kind = detector if detector != "auto" else zcfg.get("detector", "auto")
        self.detector_args = (model, conf)
        self.blur = zcfg.get("blur")
        self.smooth = smooth
        self.cap, self.det, self.zones = None, None, []
        self.status, self.message, self.next_try = "lipsa", "", 0.0
        self.frame, self.feet, self.jpg = None, [], None
        self.counts, self.people = {}, None
        self.window = deque()  # (t, total, {zonă: n}) pe ultimele `smooth` secunde
        self.frames, self.fresh = 0, False
        self.open()

    # --- sursa ---
    def open(self):
        self.next_try = time.time() + RETRY_SECONDS
        if isinstance(self.source, str) and "://" not in self.source and not os.path.exists(self.source):
            self.status, self.message = "lipsa", f"Clipul {source_label(self.source)} nu e pe acest laptop."
            return False
        cap = cv2.VideoCapture(self.source)
        ok, frame = cap.read() if cap.isOpened() else (False, None)
        if not ok or frame is None:
            cap.release()
            what = "Camera" if isinstance(self.source, int) else "Clipul"
            self.status, self.message = "lipsa", f"{what} {source_label(self.source)} nu dă imagine (poate e folosit de alt program)."
            return False
        self.cap = cap
        h, w = frame.shape[:2]
        self.zones = zones_from_cfg(self.cfg, w, h)
        if self.det is None:
            model, conf = self.detector_args
            self.det = Detector(self.kind, model, conf, self.cfg.get("person_size", 0.075), self.cfg)
        self.is_file = isinstance(self.source, str) and "://" not in self.source
        self.total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) if self.is_file else 0
        self.video_fps = cap.get(cv2.CAP_PROP_FPS) if self.is_file else 0
        if not self.video_fps or self.video_fps > 120:
            self.video_fps = 25.0
        self.read_in_clip, self.clip_t0 = 1, time.time()
        self.status, self.message = "ok", ""
        self.analyse(frame)
        return True

    def close(self):
        if self.cap is not None:
            self.cap.release()
        self.cap = None

    def rewind(self):
        # Redeschidem fișierul în loc de „sari la cadrul 0”: la unele formate saltul e nesigur.
        self.cap.release()
        self.cap = cv2.VideoCapture(self.source)
        self.read_in_clip, self.clip_t0 = 0, time.time()

    def read(self):
        """Următorul cadru. Un clip merge în ritmul lui real: dacă analiza e mai lentă, sărim cadre
        (grab, fără decodare), ca mulțimea din pagină să se miște în timp real, nu cu încetinitorul."""
        if self.is_file:
            # Unele fișiere opresc OpenCV fără eroare la ultimul cadru: reluăm clipul puțin înainte de final.
            if self.total > 10 and self.read_in_clip >= self.total - 5:
                self.rewind()
            behind = int((time.time() - self.clip_t0) * self.video_fps) - self.read_in_clip
            for _ in range(min(max(0, behind - 1), 60)):
                if not self.cap.grab():
                    break
                self.read_in_clip += 1
        ok, frame = self.cap.read()
        self.read_in_clip += 1
        if not ok and self.is_file:
            self.rewind()
            ok, frame = self.cap.read()
        return frame if ok else None

    # --- analiza ---
    def step(self):
        """Un cadru analizat. Întoarce True dacă a mers."""
        if self.status != "ok":
            if time.time() >= self.next_try and self.open():
                print(f"{self.name}: are din nou imagine.", flush=True)
            return self.status == "ok"
        try:
            frame = self.read()
        except cv2.error:
            frame = None
        if frame is None:
            self.close()
            self.status, self.message = "oprita", "Camera nu mai trimite imagine. O caut din nou singur."
            self.next_try = time.time() + 2  # prima reîncercare repede, apoi la RETRY_SECONDS
            print(f"{self.name}: s-a oprit, o caut din nou.", flush=True)
            return False
        self.analyse(frame)
        return True

    def analyse(self, frame):
        self.frames += 1
        self.fresh = True
        self.frame = frame
        self.feet = self.det.feet(frame)
        raw = {z["key"]: 0 for z in self.zones}
        for p in self.feet:
            for z in self.zones:
                if cv2.pointPolygonTest(z["pts"], p, False) >= 0:
                    raw[z["key"]] += 1
        now = time.time()
        self.window.append((now, len(self.feet), raw))
        while self.window and now - self.window[0][0] > self.smooth:
            self.window.popleft()
        self.counts, self.people = self.smoothed()

    def smoothed(self):
        """Cifre stabile: mediana pe ultimele secunde (un cadru greșit nu mai sare în pagină),
        apoi plafonul fizic pe m² și, la estimările de mulțime, rotunjirea care spune cât de precise sunt."""
        tot = float(np.median([w[1] for w in self.window]))
        counts = {}
        for z in self.zones:
            n = float(np.median([w[2].get(z["key"], 0) for w in self.window]))
            if z.get("m2"):
                n = min(n, z["m2"] * MAX_PER_M2)
            counts[z["key"]] = self.round(n)
        if self.estimate:
            tot = min(tot, sum(z["m2"] * MAX_PER_M2 for z in self.zones if z.get("m2")) or tot)
        return counts, self.round(tot)

    @property
    def estimate(self):
        return self.det is not None and self.det.kind == "densitate"

    def round(self, n):
        if not self.estimate:
            return int(round(n))
        step = 50 if n >= 2000 else 10 if n >= 200 else 5 if n >= 50 else 1
        return int(round(n / step) * step)

    def info(self):
        d = {"id": self.id, "name": self.name, "status": self.status, "source": source_label(self.source),
             "frame": f"data/cam_{self.id}.jpg"}
        if self.status == "ok":
            d.update(people=self.people, estimate=self.estimate, detector=self.det.kind)
        else:
            d["message"] = self.message
        return d


def zones_from_cfg(cfg, width, height):
    zones = []
    for key, z in (cfg.get("zones") or {}).items():
        pts = np.array([[int(x * width), int(y * height)] for x, y in z["polygon"]], dtype=np.int32)
        zones.append({"key": key, "name": z.get("name", key), "m2": z.get("m2"), "pts": pts})
    return zones


def read_json(path):
    try:
        with open(path, encoding="utf-8-sig") as f:
            return json.load(f)
    except FileNotFoundError:
        raise SystemExit(f"Nu găsesc fișierul {path}.")
    except json.JSONDecodeError as e:
        raise SystemExit(f"{os.path.basename(path)} are o greșeală de scriere pe rândul {e.lineno}: {e.msg}.")


def load_cameras(args):
    """Camerele din --cameras (mai multe surse), altfel una singură din --source și zones.json.
    Cu ambele: dacă niciuna din camerele din fișier nu are video pe laptopul ăsta, se folosește --source."""
    cams = []
    if args.cameras:
        cfg = read_json(args.cameras)
        base = os.path.dirname(os.path.abspath(args.cameras))
        for i, c in enumerate(cfg.get("cameras", []), 1):
            cid = str(c.get("id", f"cam{i}"))
            cam = Camera(cid, c.get("name", cid), resolve_source(c.get("source", ""), base), c,
                         args.detector, args.model, args.conf, args.smooth)
            print(f"{cam.name}: {'merge' if cam.status == 'ok' else cam.message}", flush=True)
            cams.append(cam)
    if args.source is not None and not any(c.status == "ok" for c in cams):
        zcfg = read_json(args.zones)
        src = resolve_source(args.source, os.getcwd())
        if cams:
            print(f"Nicio cameră din {os.path.basename(args.cameras)} nu are video aici; folosesc {source_label(src)}.", flush=True)
        cams = [Camera("cam1", zcfg.get("name", "Camera 1"), src, zcfg, args.detector, args.model, args.conf, args.smooth)]
    if not cams:
        raise SystemExit("Dă --source (un video sau 0 pentru cameră) sau --cameras (fișier cu mai multe camere).")
    return cams


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", help="fișier video sau index de cameră (0, 1, ...)")
    ap.add_argument("--cameras", help="fișier JSON cu mai multe camere (vezi python/cameras.json)")
    ap.add_argument("--zones", default=os.path.join(HERE, "zones.json"))
    ap.add_argument("--detector", default="auto", choices=["auto", "yolo", "hog", "sus", "densitate"])
    ap.add_argument("--model", default="yolov8n.pt", help="modelul YOLO (se descarcă singur prima dată)")
    ap.add_argument("--every", type=float, default=1.0, help="la câte secunde se scrie rezultatul")
    ap.add_argument("--smooth", type=float, default=2.0, help="pe câte secunde se netezesc cifrele (mediană)")
    ap.add_argument("--max-fps", type=float, default=8.0, help="câte cadre pe secundă analizează cel mult fiecare cameră")
    ap.add_argument("--conf", type=float, default=0.35)
    ap.add_argument("--no-preview", action="store_true", help="fără fereastra OpenCV (pagina web arată imaginea)")
    ap.add_argument("--child", action="store_true", help=argparse.SUPPRESS)
    ap.add_argument("--din-scurtatura", action="store_true", help=argparse.SUPPRESS)
    args = ap.parse_args()

    os.makedirs(WEB_DATA, exist_ok=True)
    out_json = os.path.join(WEB_DATA, "live_counts.json")
    cams = load_cameras(args)
    multi = len(cams) > 1
    print(f"Camere: {len(cams)} · cu imagine: {sum(c.status == 'ok' for c in cams)}", flush=True)

    history = deque(maxlen=180)
    try:  # după o repornire, păstrăm graficul ultimelor minute (doar dacă sunt aceleași camere)
        with open(out_json, encoding="utf-8") as f:
            prev = json.load(f)
        same = [c.get("id") for c in prev.get("cameras", [])] == [c.id for c in cams]
        if same and time.time() - prev.get("timestamp", 0) < 60:
            history.extend(prev.get("history", []))
    except Exception:
        pass
    gap = 1.0 / max(0.5, args.max_fps)
    last_write, t0 = 0.0, time.time()
    next_step = {c.id: 0.0 for c in cams}
    while True:
        now = time.time()
        busy = False
        for c in cams:
            if now >= next_step[c.id]:
                next_step[c.id] = now + gap
                c.step()
                busy = True
        if not busy:  # toate camerele au analizat destul în secunda asta: lăsăm procesorul liber
            time.sleep(min(0.05, max(0.0, min(next_step.values()) - time.time())))

        now = time.time()
        if now - last_write >= args.every:
            dt = max(0.001, now - t0)
            fps = {c.id: c.frames / dt for c in cams}
            for c in cams:
                c.frames = 0
            t0, last_write = now, now
            live = [c for c in cams if c.status == "ok"]
            # Zonele camerelor care merg; cu mai multe camere, cheia și numele au și camera.
            zones, flat = {}, {}
            for c in live:
                for z in c.zones:
                    key = f"{c.id}/{z['key']}" if multi else z["key"]
                    n = c.counts.get(z["key"], 0)
                    flat[key] = n
                    zones[key] = {
                        "name": f"{c.name} · {z['name']}" if multi else z["name"],
                        "camera": c.id,
                        "people": n,
                        "density": round(n / z["m2"], 2) if z.get("m2") else None,
                    }
            detected = sum(c.people for c in live)
            history.append({"t": round(now, 1), "detected": detected, "zones": flat,
                            "cams": {c.id: c.people for c in live}})
            cameras = []
            for c in cams:
                if c.status == "ok" and c.fresh:
                    c.jpg = encode_jpg(privacy_frame(c.frame, c.zones, c.feet, heat=c.det.heat, blur=c.blur))
                    c.fresh = False
                    if c.jpg:
                        _write_atomic(os.path.join(WEB_DATA, f"cam_{c.id}.jpg"), c.jpg)
                info = c.info()
                if c.status == "ok":
                    info["fps"] = round(fps[c.id], 1)
                cameras.append(info)
            if live and live[0].jpg:  # imaginea principală (pentru paginile vechi) = prima cameră care merge
                _write_atomic(os.path.join(WEB_DATA, "live_frame.jpg"), live[0].jpg)
            data = {
                "timestamp": now,
                "source": (cameras[0]["source"] if not multi else f"{len(cams)} camere"),
                "detector": live[0].det.kind if live else None,
                "estimate": any(c.estimate for c in live),
                "fps": round(min(fps[c.id] for c in live), 1) if live else 0,
                "detected": detected,
                "zones": zones,
                "cameras": cameras,
                "history": list(history),
            }
            write_atomic_json(out_json, data)
            print(" | ".join(f"{c['name']}: {c.get('people', '–')}" for c in cameras),
                  f"· total {detected} · {data['fps']:.1f} cadre/s", flush=True)

        if not args.no_preview and cams[0].status == "ok":
            c = cams[0]
            view = privacy_frame(c.frame, c.zones, c.feet, width=960, heat=c.det.heat, blur=c.blur)
            cv2.imshow("Crowd Analytics - analiza video (q pentru iesire)", view)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break

    for c in cams:
        c.close()
    cv2.destroyAllWindows()


def serve_pages(port=5174):
    """Servește paginile din web/ pe un port al analizei, ca pagina video să vadă sigur datele scrise aici."""
    import functools
    import threading
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def end_headers(self):
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            super().end_headers()

    root = os.path.abspath(os.path.join(HERE, "..", "web"))
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Quiet, directory=root))
    except OSError:
        print(f"Portul {port} e deja folosit (probabil de o analiză pornită înainte).", flush=True)
        return
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    print(f"Pagina: http://localhost:{port}/video.html", flush=True)


def supervise():
    """Pornește analiza ca proces separat și o repornește dacă se oprește sau se blochează
    (unele video-uri opresc OpenCV fără eroare; o cameră USB scoasă poate bloca citirea)."""
    serve_pages()
    cmd = [sys.executable, os.path.abspath(__file__), *sys.argv[1:], "--child"]
    out_json = os.path.join(WEB_DATA, "live_counts.json")
    wait = 3
    while True:
        started = time.time()
        try:
            child = subprocess.Popen(cmd)
            while child.poll() is None:
                time.sleep(2)
                try:
                    quiet = time.time() - os.path.getmtime(out_json)
                except OSError:
                    quiet = time.time() - started
                if time.time() - started > 45 and quiet > 30:  # pornită, dar nu mai scrie nimic: blocată
                    print("Analiza nu mai răspunde de 30 s. O repornesc.", flush=True)
                    child.kill()
            code = child.wait()
        except KeyboardInterrupt:
            try:
                child.kill()
            except Exception:
                pass
            return
        if code == 0 and "--no-preview" not in sys.argv:
            return  # oprită de om din fereastră (tasta q)
        # Moare imediat (ex. fișier de camere greșit): așteptăm tot mai mult, până la 30 s, ca să nu ruleze în buclă.
        wait = 3 if time.time() - started > 60 else min(30, wait * 2)
        print(f"Analiza s-a oprit (cod {code}). O repornesc în {wait} s...", flush=True)
        time.sleep(wait)


if __name__ == "__main__":
    if "--child" in sys.argv or "--no-supervise" in sys.argv:
        if "--no-supervise" in sys.argv:
            sys.argv.remove("--no-supervise")
        main()
    else:
        supervise()
