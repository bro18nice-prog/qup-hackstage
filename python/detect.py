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


def load_zones(path, width, height):
    with open(path, encoding="utf-8") as f:
        cfg = json.load(f)
    zones = []
    for key, z in cfg["zones"].items():
        # Poligoanele sunt în coordonate relative (0–1), deci merg pe orice rezoluție.
        pts = np.array([[int(x * width), int(y * height)] for x, y in z["polygon"]], dtype=np.int32)
        zones.append({"key": key, "name": z.get("name", key), "m2": z.get("m2"), "pts": pts})
    return zones


def _replace(tmp, path):
    """Pe Windows, un fișier citit chiar acum de server nu poate fi înlocuit: mai încercăm puțin, apoi sărim cadrul."""
    for _ in range(5):
        try:
            os.replace(tmp, path)
            return True
        except PermissionError:
            time.sleep(0.02)
    return False


def write_atomic_json(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    _replace(tmp, path)


def write_atomic_jpg(path, img):
    tmp = path + ".tmp.jpg"
    cv2.imwrite(tmp, img, [cv2.IMWRITE_JPEG_QUALITY, 86])
    _replace(tmp, path)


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
        self.boxes = []  # fețele găsite (doar pentru "fete"), ca să fie acoperite în imagine
        if self.kind == "persoane":
            self.net = load_ssd()
            if self.net is None:  # fără rețea (nu s-a putut descărca): rămânem la fețe + cap și umeri
                self.kind = "fete"
            else:
                base = getattr(getattr(cv2, "data", None), "haarcascades", "")
                fp = os.path.join(base, "haarcascade_frontalface_default.xml")
                self.faces = cv2.CascadeClassifier(fp) if base and os.path.exists(fp) else None
                return
        if self.kind == "fete":
            base = getattr(getattr(cv2, "data", None), "haarcascades", "")
            path = os.path.join(base, "haarcascade_frontalface_default.xml")
            self.faces = cv2.CascadeClassifier(path) if base and os.path.exists(path) else None
            if self.faces is None or self.faces.empty():
                raise RuntimeError("detectorul de fețe din OpenCV lipsește (instalează opencv-python 4)")
            ub = os.path.join(base, "haarcascade_upperbody.xml")
            self.upper = cv2.CascadeClassifier(ub) if os.path.exists(ub) else None  # cap + umeri: merge și din spate
            return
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
        if self.kind == "persoane":
            return self.feet_ssd(frame)
        if self.kind == "fete":
            return self.feet_faces(frame)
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
        roi = self.roi_mask(mask.shape)
        if roi is not None:  # doar zona din cameras.json (ex. ringul, fără tribune)
            mask &= roi
        ps = self.person_size * 480  # lățimea unei persoane, în pixeli
        k_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (max(3, int(ps * 0.22)),) * 2)
        k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (max(3, int(ps * 0.35)),) * 2)
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k_open)  # scoate balustrade și umbre subțiri
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k_close)
        rows = np.nonzero(mask.any(axis=1))[0]
        top, bottom = (rows[0], rows[-1] + 1) if len(rows) else (0, mask.shape[0])
        n, labels, stats, cents = cv2.connectedComponentsWithStats(mask)
        typical = ps * ps * 0.55
        pts = []
        crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 10, 1.0)
        for i in range(1, n):
            area = stats[i, cv2.CC_STAT_AREA]
            if area < typical * 0.25:
                continue
            x0_, y0_, bw_, bh_ = stats[i, :4]
            if max(bw_, bh_) > 4 * min(bw_, bh_) and area < 0.35 * bw_ * bh_:
                continue  # bare, balustrade, margini de scenă: lungi și subțiri, nu oameni
            if "person_size_far" in self.cfg:  # cu perspectivă: oamenii de jos (aproape) sunt mai mari
                f = min(1.0, max(0.0, (cents[i][1] - top) / max(1, bottom - top)))
                p_ = (self.cfg["person_size_far"] + (self.cfg.get("person_size_near", self.person_size) - self.cfg["person_size_far"]) * f) * 480
                typical = p_ * p_ * 0.55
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


    def feet_ssd(self, frame):
        """Oameni întregi sau pe jumătate, din față, din spate sau din profil (rețea MobileNet-SSD).
        Pentru imagine acoperim capul fiecăruia (partea de sus a casetei) și orice față găsită."""
        h, w = frame.shape[:2]
        conf = self.cfg.get("conf", self.conf)
        # Tot cadrul, plus (pentru telefon) patru bucăți care se suprapun: oamenii mici, de departe, se văd mai bine.
        views = [(0, 0, w, h)]
        if self.cfg.get("tiles"):
            tw, th = int(w * 0.6), int(h * 0.6)
            views += [(x, y, tw, th) for x in (0, w - tw) for y in (0, h - th)]
        found = []
        for vx, vy, vw, vh in views:
            crop = frame[vy:vy + vh, vx:vx + vw]
            blob = cv2.dnn.blobFromImage(cv2.resize(crop, (300, 300)), 0.007843, (300, 300), 127.5)
            self.net.setInput(blob)
            for det in self.net.forward()[0, 0]:
                if int(det[1]) == 15 and det[2] >= conf:  # 15 = persoană
                    found.append((float(det[2]), vx + det[3] * vw, vy + det[4] * vh, vx + det[5] * vw, vy + det[6] * vh))
        found.sort(reverse=True)
        pts, boxes, kept = [], [], []
        for score, x0, y0, x1, y1 in found:
            x0, y0, x1, y1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
            if x1 - x0 < 10 or y1 - y0 < 10:
                continue
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            if any(iou((x0, y0, x1, y1), k) > 0.4 or (k[0] <= cx <= k[2] and k[1] <= cy <= k[3]) for k in kept):
                continue
            kept.append((x0, y0, x1, y1))
            bw, bh = x1 - x0, y1 - y0
            pts.append(((x0 + x1) / 2, y0 + bh * 0.3))
            hh = min(bh * 0.4, bw * 0.9)  # capul: sus, la mijloc
            boxes.append((x0 + bw * 0.2, y0, bw * 0.6, hh))
        if self.faces is not None and not self.faces.empty():
            s = 480 / w
            g = cv2.equalizeHist(cv2.cvtColor(cv2.resize(frame, (480, int(h * s))), cv2.COLOR_BGR2GRAY))
            for x, y, fw, fh in self.faces.detectMultiScale(g, 1.15, 5, minSize=(24, 24)):
                boxes.append((x / s, y / s, fw / s, fh / s))
        self.boxes = boxes
        return pts

    def feet_faces(self, frame):
        """Camera laptopului (demo live): oamenii după față SAU după cap și umeri (și cu spatele).
        Fețele găsite sunt apoi acoperite cu pixeli în imagine; cine stă cu spatele are doar capul estompat."""
        h, w = frame.shape[:2]
        s = 480 / w
        g = cv2.equalizeHist(cv2.cvtColor(cv2.resize(frame, (480, int(h * s))), cv2.COLOR_BGR2GRAY))
        faces = list(self.faces.detectMultiScale(g, scaleFactor=1.15, minNeighbors=5, minSize=(28, 28)))
        bodies = []
        if self.upper is not None and not self.upper.empty():
            bodies = list(self.upper.detectMultiScale(g, scaleFactor=1.1, minNeighbors=3, minSize=(int(g.shape[1] * 0.18), int(g.shape[0] * 0.18))))
        people = [("fata", f) for f in faces]
        for b in bodies:  # un corp fără față în el = om cu spatele sau din profil
            bx, by, bw, bh = b
            if not any(bx - 10 <= fx + fw / 2 <= bx + bw + 10 and by - 10 <= fy + fh / 2 <= by + bh * 0.8 for fx, fy, fw, fh in faces):
                people.append(("corp", b))
        boxes, pts = [], []
        for kind, (x, y, bw, bh) in people:
            if kind == "fata":
                boxes.append((x / s, y / s, bw / s, bh / s))
                pts.append(((x + bw / 2) / s, (y + bh / 2) / s))
            else:  # capul e în treimea de sus a casetei, la mijloc
                hx, hy, hw, hh = x + bw * 0.3, y, bw * 0.4, bh * 0.45
                boxes.append((hx / s, hy / s, hw / s, hh / s))
                pts.append(((x + bw / 2) / s, (y + bh * 0.25) / s))
        self.boxes = boxes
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
        if self.cfg.get("fill"):
            # Filmat din lateral, într-o sală plină: oamenii din față au haine și fețe netede, fără textură măruntă.
            # Închidem golurile din mulțime, ca și ei să fie numărați; rămân goale doar zonele mari, fără oameni.
            k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))
            mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k)
            filled = mask.copy()
            ff = np.zeros((mask.shape[0] + 2, mask.shape[1] + 2), np.uint8)
            cv2.floodFill(filled, ff, (0, mask.shape[0] - 1) if not mask[-1, 0] else (0, 0), 255)
            holes = cv2.bitwise_not(filled)
            mask = cv2.bitwise_or(mask, holes)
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
            st = max(1, int(step))
            xs = np.nonzero(mask[row, ::st])[0]
            band = mask[int(y):int(y + step)]
            for x in xs:
                cell = band[:, x * st:(x + 1) * st]
                cy, cx = np.nonzero(cell)
                if len(cx):  # punctul stă pe mijlocul mulțimii din celulă, nu pe o grilă perfectă
                    pts.append(((x * st + cx.mean()) / s, (int(y) + cy.mean()) / s))
                else:
                    pts.append(((x * st + step / 2) / s, row / s))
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

SSD_URLS = {
    "deploy.prototxt": "https://raw.githubusercontent.com/chuanqi305/MobileNet-SSD/master/deploy.prototxt",
    "mobilenet_iter_73000.caffemodel": "https://github.com/chuanqi305/MobileNet-SSD/raw/master/mobilenet_iter_73000.caffemodel",
}


def load_ssd():
    """Rețeaua MobileNet-SSD (≈23 MB), descărcată o singură dată în python/models."""
    folder = os.path.join(HERE, "models")
    os.makedirs(folder, exist_ok=True)
    paths = {}
    for name, url in SSD_URLS.items():
        path = os.path.join(folder, name)
        if not os.path.exists(path) or os.path.getsize(path) < 1000:
            try:
                import urllib.request
                print(f"Descarc {name} (o singură dată)...", flush=True)
                tmp = path + ".part"
                urllib.request.urlretrieve(url, tmp)
                os.replace(tmp, path)
            except Exception as e:
                print(f"Nu am putut descărca {name}: {e}. Folosesc detectorul de fețe.", flush=True)
                return None
        paths[name] = path
    try:
        return cv2.dnn.readNetFromCaffe(paths["deploy.prototxt"], paths["mobilenet_iter_73000.caffemodel"])
    except (cv2.error, AttributeError) as e:
        print(f"Rețeaua nu se poate încărca: {e}. Folosesc detectorul de fețe.", flush=True)
        return None


def iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0])); iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    return inter / max(1e-6, (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter)


def privacy_frame(frame, zones, feet, width=640, heat=None, blur=None, enhance=False, sharp=False, near=None, boxes=None, pad=0.0):
    """Imagine mică și ușor estompată: se văd siluetele și câte un punct pe persoană, nu fețele."""
    h, w = frame.shape[:2]
    s = width / w
    small = cv2.resize(frame, (width, int(h * s)), interpolation=cv2.INTER_AREA)
    # Estompare ușoară (fețele nu se recunosc, siluetele se văd) și puțin mai întunecat, ca punctele să iasă în evidență.
    if enhance:  # scenă întunecată: luminăm imaginea ca să se vadă sala
        lab = cv2.cvtColor(small, cv2.COLOR_BGR2LAB)
        lab[..., 0] = cv2.createCLAHE(2.5, (8, 8)).apply(lab[..., 0])
        small = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
    if boxes:  # fețele: pixeli mari peste fiecare, înainte de orice altceva
        small = small.copy()
        for x, y, bw, bh in boxes:
            x0, y0 = max(0, int((x - bw * (0.15 + pad)) * s)), max(0, int((y - bh * (0.25 + pad)) * s))
            x1, y1 = min(small.shape[1], int((x + bw * (1.15 + pad)) * s)), min(small.shape[0], int((y + bh * (1.2 + pad)) * s))
            if x1 > x0 and y1 > y0:
                roi = small[y0:y1, x0:x1]
                tiny = cv2.resize(roi, (max(1, (x1 - x0) // 7), max(1, (y1 - y0) // 7)), interpolation=cv2.INTER_AREA)
                small[y0:y1, x0:x1] = cv2.resize(tiny, (x1 - x0, y1 - y0), interpolation=cv2.INTER_NEAREST)
    if sharp:
        # Imagine clară: oamenii de departe sunt prea mici ca să fie recunoscuți; zona din apropiere se estompează mai jos.
        soft = small.copy()
        soft = cv2.GaussianBlur(soft, (0, 0), 0.7)
        if near:  # zona din apropiere (oameni mari): estompată, ca fețele să nu se recunoască
            m = np.zeros(soft.shape[:2], np.uint8)
            cv2.fillPoly(m, [np.array([[int(x * soft.shape[1]), int(y * soft.shape[0])] for x, y in near], np.int32)], 255)
            m = cv2.GaussianBlur(m, (0, 0), 6)[..., None] / 255.0
            far_ = cv2.GaussianBlur(soft, (0, 0), (blur or 3.0) * width / 640)
            soft = (soft * (1 - m) + far_ * m).astype(np.uint8)
    else:
        sigma = (blur if blur is not None else 2.9) * width / 640
        soft = cv2.GaussianBlur(small, (0, 0), max(0.6, sigma))
    soft = cv2.convertScaleAbs(soft, alpha=1.0 if (enhance or sharp) else 0.8, beta=0)
    overlay = soft.copy()
    for z in zones:
        pts = (z["pts"] * s).astype(np.int32)
        cv2.polylines(overlay, [pts], True, (166, 230, 46), 1, cv2.LINE_AA)
    soft = cv2.addWeighted(overlay, 0.6, soft, 0.4, 0)
    for z in zones:
        zp = (z["pts"] * s).astype(np.float32)
        x, y = zp.mean(axis=0) - (40, 8)  # numele zonei, pe mijlocul ei
        label = unicodedata.normalize("NFKD", z["name"]).encode("ascii", "ignore").decode() or z["key"]
        cv2.putText(soft, label, (int(x) + 8, int(y) + 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(soft, label, (int(x) + 8, int(y) + 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (166, 230, 46), 1, cv2.LINE_AA)
    if heat is not None:  # mulțime densă: zona ocupată ușor colorată și conturată, restul imaginii normal
        m = cv2.resize(heat, (soft.shape[1], soft.shape[0]), interpolation=cv2.INTER_NEAREST)
        m = cv2.medianBlur(cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))), 11)  # contur neted, ușor de citit
        tint = soft.copy()
        on = m > 0
        tint[on] = (0.72 * tint[on] + 0.28 * np.array([112, 84, 255])).astype(np.uint8)
        contours, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        contours = [c for c in contours if cv2.contourArea(c) > m.size * 0.002]
        cv2.drawContours(tint, contours, -1, (112, 84, 255), 2, cv2.LINE_AA)
        soft = tint
    r = max(4, int(width / 100))
    for x, y in feet:
        c = (int(x * s), int(y * s))
        cv2.circle(soft, c, r, (250, 139, 167), -1, cv2.LINE_AA)
        cv2.circle(soft, c, r, (255, 255, 255), 1, cv2.LINE_AA)
    return soft


class Camera:
    """O sursă video cu zonele și detectorul ei. Video-urile se reiau de la capăt, pentru demo."""

    def __init__(self, cid, name, source, zcfg, detector, model, conf):
        self.id, self.name = cid, name
        self.source = int(source) if str(source).isdigit() else source
        self.is_live = isinstance(self.source, int) or source == "telefon"
        self.last_ok = 0.0
        self.open_cap()
        self.mirror = bool(zcfg.get("mirror"))
        if not self.cap.isOpened():
            raise RuntimeError(f"Nu pot deschide sursa: {source}")
        self.width = int(self.cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 1280
        self.height = int(self.cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 720
        self.zcfg = zcfg
        self.zones = zones_from_cfg(zcfg, self.width, self.height)
        # O cameră poate avea mai multe regiuni, fiecare cu detectorul ei (ex. ringul departe + oamenii din apropiere).
        self.regions = []
        for rc in zcfg.get("regions") or [zcfg]:
            kind = detector if detector != "auto" else rc.get("detector", "auto")
            show = rc.get("show", "heat" if kind == "densitate" else "dots")
            self.regions.append((Detector(kind, model, conf, rc.get("person_size", 0.075), rc), show))
        self.det = self.regions[0][0]
        self.dots, self.heat = [], None
        self.blur = zcfg.get("blur")
        self.enhance = bool(zcfg.get("clahe"))
        self.sharp = bool(zcfg.get("sharp"))  # imagine clară, doar zona din apropiere estompată
        self.near = zcfg.get("privacy_near")  # zona cu oameni aproape de cameră: estompată mai tare
        self.out_width = min(1280 if self.is_live else 960, self.width)
        # Unele fișiere opresc OpenCV fără eroare la ultimul cadru, așa că reluăm clipul puțin înainte de final.
        self.total = int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT)) if isinstance(self.source, str) else 0
        self.read_in_clip, self.frames = 0, 0
        self.frame, self.feet, self.counts = None, [], {z["key"]: 0 for z in self.zones}
        self.dots, self.boxes, self.heat = [], [], None

    def open_cap(self):
        if self.source == "telefon":
            self.cap = PhoneCapture()
        elif isinstance(self.source, int):
            # camera laptopului: DirectShow pe Windows (pornește repede), imagine mare, întârziere mică
            self.cap = cv2.VideoCapture(self.source, cv2.CAP_DSHOW) if os.name == "nt" else cv2.VideoCapture(self.source)
            self.cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
            self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
            self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
            self.cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        else:
            self.cap = cv2.VideoCapture(self.source)

    def reopen(self):
        self.cap.release()
        self.cap = cv2.VideoCapture(self.source)
        self.read_in_clip = 0

    def step(self):
        frame = self.grab()
        if frame is None:
            return False
        self.analyze(frame)
        return True

    def grab(self):
        """Doar citește următorul cadru (fără detectare)."""
        if not self.is_live and self.total > 10 and self.read_in_clip >= self.total - 5:
            self.reopen()
        ok, frame = self.cap.read()
        self.read_in_clip += 1
        if not ok:
            if self.is_live or not isinstance(self.source, str):
                return None
            self.reopen()
            ok, frame = self.cap.read()
            if not ok:
                return None
        self.frames += 1
        self.last_ok = time.time()
        if (frame.shape[1], frame.shape[0]) != (self.width, self.height):  # telefonul se poate roti
            self.width, self.height = frame.shape[1], frame.shape[0]
            self.out_width = min(1280 if self.is_live else 960, self.width)
            self.zones = zones_from_cfg(self.zcfg, self.width, self.height)
        if self.mirror:
            frame = cv2.flip(frame, 1)  # camera laptopului: ca într-o oglindă
        self.frame = frame
        return frame

    def analyze(self, frame):
        """Detectarea pe un cadru; rezultatele se schimbă toate deodată."""
        feet, dots, heat, boxes = [], [], None, []
        for det, show in self.regions:
            pts = det.feet(frame)
            feet += pts
            boxes += getattr(det, "boxes", [])
            if show == "dots":
                dots += pts
            elif det.heat is not None:
                heat = det.heat if heat is None else cv2.bitwise_or(heat, det.heat)
        counts = {z["key"]: 0 for z in self.zones}
        for p in feet:
            for z in self.zones:
                if cv2.pointPolygonTest(z["pts"], p, False) >= 0:
                    counts[z["key"]] += 1
        # totul deodată, ca firul care scrie pagina să nu vadă o stare pe jumătate
        self.feet, self.dots, self.heat, self.boxes, self.counts = feet, dots, heat, boxes, counts


def zones_from_cfg(cfg, width, height):
    zones = []
    for key, z in cfg["zones"].items():
        pts = np.array([[int(x * width), int(y * height)] for x, y in z["polygon"]], dtype=np.int32)
        zones.append({"key": key, "name": z.get("name", key), "m2": z.get("m2"), "pts": pts})
    return zones


SKIPPED = []  # camerele live care n-au pornit, cu motivul (apar pe pagină, ca să știi ce s-a întâmplat)


def load_cameras(args):
    """Camerele din --cameras (mai multe surse), altfel una singură din --source și zones.json."""
    if args.cameras:
        with open(args.cameras, encoding="utf-8") as f:
            cfg = json.load(f)
        cams = []
        for i, c in enumerate(cfg["cameras"], 1):
            cid = c.get("id", f"cam{i}")
            try:
                cams.append(Camera(cid, c.get("name", cid), c["source"], c, args.detector, args.model, args.conf))
                print(f"{c.get('name', cid)}: {c['source']}", flush=True)
            except Exception as e:  # o cameră fără video nu oprește demo-ul
                print(f"{c.get('name', cid)}: sărită ({e})", flush=True)
                if str(c.get("source")).isdigit() or c.get("source") == "telefon":
                    SKIPPED.append({"id": cid, "name": c.get("name", cid), "reason": str(e)})
        if not cams:
            raise SystemExit("Nicio cameră nu are video. Verifică sursele din " + args.cameras)
        return cams
    if args.source is None:
        raise SystemExit("Dă --source (un video sau 0 pentru cameră) sau --cameras (fișier cu mai multe camere).")
    with open(args.zones, encoding="utf-8") as f:
        zcfg = json.load(f)
    return [Camera("cam1", zcfg.get("name", "Camera 1"), args.source, zcfg, args.detector, args.model, args.conf)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", help="fișier video sau index de cameră (0, 1, ...)")
    ap.add_argument("--cameras", help="fișier JSON cu mai multe camere (vezi python/cameras.json)")
    ap.add_argument("--zones", default=os.path.join(HERE, "zones.json"))
    ap.add_argument("--detector", default="auto", choices=["auto", "yolo", "hog", "sus", "densitate", "fete", "persoane"])
    ap.add_argument("--model", default="yolov8n.pt", help="modelul YOLO (se descarcă singur prima dată)")
    ap.add_argument("--every", type=float, default=1.0, help="la câte secunde se scrie rezultatul")
    ap.add_argument("--conf", type=float, default=0.35)
    ap.add_argument("--no-preview", action="store_true", help="fără fereastra OpenCV (pagina web arată imaginea)")
    ap.add_argument("--child", action="store_true", help=argparse.SUPPRESS)
    ap.add_argument("--din-scurtatura", action="store_true", help=argparse.SUPPRESS)
    args = ap.parse_args()

    cams = load_cameras(args)
    multi = len(cams) > 1
    os.makedirs(WEB_DATA, exist_ok=True)
    out_json = os.path.join(WEB_DATA, "live_counts.json")
    print(f"Camere: {len(cams)} · detector: {cams[0].det.kind}", flush=True)

    history = deque(maxlen=180)
    try:  # după o repornire, păstrăm graficul ultimelor minute
        with open(out_json, encoding="utf-8") as f:
            prev = json.load(f)
        if time.time() - prev.get("timestamp", 0) < 60:
            history.extend(prev.get("history", []))
    except Exception:
        pass
    last_write, t0 = 0.0, time.time()
    for c in cams:  # un prim cadru de la fiecare cameră, ca toate să aibă imagine de la început
        c.step()
    live = [c for c in cams if c.is_live]
    rest = [c for c in cams if not c.is_live]

    control = {"activ": "live"}

    def control_loop():
        """Ce cameră live e pornită (butoanele din pagină), citit de la serverul paginii."""
        import urllib.request
        while True:
            try:
                with urllib.request.urlopen("http://127.0.0.1:5174/api/control", timeout=2) as r:
                    control["activ"] = json.loads(r.read())["activ"]
            except Exception:
                pass
            time.sleep(0.4)

    def push_live(cid, img):
        """Imaginea live merge în memoria serverului paginii (nu printr-un fișier): fluidă și fără blocaje pe Windows."""
        import urllib.request
        ok, jpg = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 82])
        if not ok:
            return
        try:
            urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:5174/api/frame/{cid}", data=jpg.tobytes(),
                                                          headers={"Content-Type": "image/jpeg"}, method="POST"), timeout=2).read()
        except Exception:
            write_atomic_jpg(os.path.join(WEB_DATA, f"cam_{cid}.jpg"), img)  # fără server: măcar fișierul

    def live_loop(c):
        """Camerele live: imaginea se afișează la fiecare cadru, iar detectarea merge în paralel, cât de repede poate.
        Bulinele și capetele acoperite vin din ultima detectare (casetele sunt mărite, ca să acopere și mișcarea)."""
        import threading
        latest = {"f": None, "n": 0}

        def detect_loop():
            done = 0
            while True:
                try:
                    if latest["n"] == done or latest["f"] is None:
                        time.sleep(0.01); continue
                    done = latest["n"]
                    c.analyze(latest["f"])
                except Exception as e:
                    print(f"{c.name}: detectarea a dat eroare ({e}), continui", flush=True)
                    time.sleep(0.2)
        threading.Thread(target=detect_loop, daemon=True).start()
        closed = False
        while True:
            try:
                if control["activ"] != c.id:  # oprită din pagină: camera laptopului se eliberează (se stinge ledul)
                    if isinstance(c.source, int) and not closed:
                        c.cap.release(); closed = True
                    c.last_ok = 0.0
                    time.sleep(0.2); continue
                if closed:
                    c.open_cap(); closed = False
                f = c.grab()
                if f is None:
                    time.sleep(0.03); continue
                latest["f"], latest["n"] = f, latest["n"] + 1
                push_live(c.id, privacy_frame(f, c.zones, c.dots, width=c.out_width, heat=c.heat, blur=c.blur,
                                              enhance=c.enhance, sharp=c.sharp, near=c.near, boxes=c.boxes, pad=0.35))
            except Exception as e:  # nimic nu oprește camera live
                print(f"{c.name}: eroare ({e}), continui", flush=True)
                time.sleep(0.2)

    import threading
    threading.Thread(target=control_loop, daemon=True).start()
    for c in live:
        threading.Thread(target=live_loop, args=(c,), daemon=True).start()
    turn = 0
    while True:
        # clipurile înregistrate se iau pe rând, câte unul pe pas
        if rest:
            c = rest[turn % len(rest)]; turn += 1
            c.step()
        else:
            time.sleep(0.05)

        now = time.time()
        if now - last_write >= args.every:
            dt = max(0.001, now - t0)
            fps = {c.id: c.frames / dt for c in cams}
            for c in cams:
                c.frames = 0
            t0, last_write = now, now
            # pe pagină: camerele care au imagine; cele live doar dacă au trimis ceva în ultimele 3 secunde
            shown = [c for c in cams if c.frame is not None and (not c.is_live or (now - c.last_ok < 3 and control["activ"] == c.id))]
            if not shown:
                continue
            # Zonele tuturor camerelor; cu mai multe camere, cheia și numele au și camera.
            zones, flat = {}, {}
            for c in shown:
                for z in c.zones:
                    key = f"{c.id}/{z['key']}" if multi else z["key"]
                    n = c.counts[z["key"]]
                    flat[key] = n
                    zones[key] = {
                        "name": f"{c.name} · {z['name']}" if multi else z["name"],
                        "camera": c.id,
                        "people": n,
                        "density": round(n / z["m2"], 2) if z.get("m2") else None,
                    }
            detected = sum(len(c.feet) for c in shown)
            history.append({"t": round(now, 1), "detected": detected, "zones": flat,
                            "cams": {c.id: len(c.feet) for c in shown}})
            cameras = []
            for c in shown:
                jpg = f"cam_{c.id}.jpg"
                if not c.is_live:  # camera live își scrie singură imaginea, pe firul ei
                  write_atomic_jpg(os.path.join(WEB_DATA, jpg), privacy_frame(c.frame, c.zones, c.dots, width=c.out_width, heat=c.heat, blur=c.blur, enhance=c.enhance, sharp=c.sharp, near=c.near, boxes=c.boxes))
                cameras.append({"id": c.id, "name": c.name, "people": len(c.feet), "fps": round(fps[c.id], 1), "detector": c.det.kind,
                                "source": "telefon" if c.source == "telefon" else (os.path.basename(str(c.source)) if isinstance(c.source, str) else f"camera {c.source}"),
                                "frame": f"live/{c.id}.jpg" if c.is_live else f"data/{jpg}"})
            f0 = shown[0]
            write_atomic_jpg(os.path.join(WEB_DATA, "live_frame.jpg"), privacy_frame(f0.frame, f0.zones, f0.dots, width=f0.out_width, heat=f0.heat, blur=f0.blur, enhance=f0.enhance, sharp=f0.sharp, near=f0.near, boxes=f0.boxes))
            data = {
                "timestamp": now,
                "source": cameras[0]["source"] if not multi else f"{len(shown)} camere",
                "detector": shown[0].det.kind,
                "fps": round(min(fps[c.id] for c in shown), 1),
                "detected": detected,
                "zones": zones,
                "cameras": cameras,
                "activ": control["activ"],
                "history": list(history),
            }
            # camerele live apar mereu pe pagină (ca să poți reveni la ele), chiar dacă acum nu trimit imagine
            for c in cams:
                if c.is_live and c not in shown:
                    if control["activ"] != c.id:
                        why = "Oprită. Pornește-o din butoanele de deasupra."
                    elif c.source == "telefon":
                        why = "Scanează codul QR cu telefonul și apasă „Pornește camera”."
                    else:
                        why = "Camera laptopului nu trimite imagine (e folosită de altă aplicație?)."
                    data["cameras"].insert(0, {"id": c.id, "name": c.name, "people": 0, "status": "off", "reason": why, "detector": c.det.kind,
                                            "source": "telefon" if c.source == "telefon" else "camera", "frame": None})
            for sk in reversed(SKIPPED):
                data["cameras"].insert(0, {"id": sk["id"], "name": sk["name"], "people": 0, "status": "off",
                                        "reason": "Nu a pornit: " + sk["reason"], "frame": None})
            write_atomic_json(out_json, data)
            print(" | ".join(f"{c['name']}: {c['people']}" for c in cameras), f"· total {detected} · {data['fps']:.1f} cadre/s", flush=True)

        if not args.no_preview and cams[0].frame is not None:
            view = privacy_frame(cams[0].frame, cams[0].zones, cams[0].dots, width=960, heat=cams[0].heat, blur=cams[0].blur, enhance=cams[0].enhance)
            cv2.imshow("Crowd Analytics - analiza video (q pentru iesire)", view)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break

    for c in cams:
        c.cap.release()
    cv2.destroyAllWindows()


PHONE_IN = os.path.join(WEB_DATA, "telefon_in.jpg")
# Camera telefonului prin internet: telefonul pune ultima imagine în Supabase, laptopul o citește de acolo.
# Merge pe orice rețea (și pe datele mobile), fără ca telefonul să vadă laptopul.
CLOUD = {
    "url": "https://bywgiyyqwyrbvyfuqtcx.supabase.co",
    "key": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ5d2dpeXlxd3lyYnZ5ZnVxdGN4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM3OTkxODYsImV4cCI6MjEwOTM3NTE4Nn0.lwOWEw0o8_K4EJL90ncCYtY7zR6NQW63Ep2WpxQBq0U",
}
PHONE_PAGE = "https://qup-hackstage-web.vercel.app/telefon.html"


def cloud_result_pusher(code):
    """Trimite înapoi la telefon imaginea analizată (cu punctele), ca s-o vadă și pe ecranul lui."""
    import base64
    import urllib.request
    url = f"{CLOUD['url']}/rest/v1/qup_camera?on_conflict=id"
    hdr = {"apikey": CLOUD["key"], "Authorization": f"Bearer {CLOUD['key']}", "Content-Type": "application/json",
           "Prefer": "resolution=merge-duplicates,return=minimal"}
    last = 0.0
    while True:
        try:
            img = Store.live.get("telefon")
            if img and id(img) != last and Store.activ == "telefon":
                last = id(img)
                b64 = base64.b64encode(img).decode()
                body = json.dumps({"id": code + "r", "img": b64, "at": time.strftime("%Y-%m-%dT%H:%M:%S%z")}).encode()
                urllib.request.urlopen(urllib.request.Request(url, data=body, headers=hdr, method="POST"), timeout=5).read()
            time.sleep(0.25)
        except Exception:
            time.sleep(1.0)


def cloud_poller(code):
    """Citește din Supabase ultima imagine a telefonului (codul sesiunii) și o pune unde o caută analiza."""
    import base64
    import urllib.request
    url = f"{CLOUD['url']}/rest/v1/qup_camera?id=eq.{code}&select=img,at"
    hdr = {"apikey": CLOUD["key"], "Authorization": f"Bearer {CLOUD['key']}"}
    last = None
    while True:
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=hdr), timeout=5) as r:
                rows = json.loads(r.read())
            if rows and rows[0]["at"] != last:
                last = rows[0]["at"]
                data = base64.b64decode(rows[0]["img"].split(",")[-1])
                if data[:2] == b"\xff\xd8" and (Store.activ == "telefon" or time.time() - Store.phone[2] > 5):
                    Store.put_phone(data)
            time.sleep(0.12)
        except Exception:
            time.sleep(1.0)  # fără internet: încercăm din nou


def lan_ips():
    """Adresele laptopului în rețeaua locală, cea mai probabilă prima (fără VirtualBox, WSL sau Hyper-V)."""
    import socket
    ips = []
    try:
        sk = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sk.connect(("8.8.8.8", 80))  # nu trimite nimic, doar alege placa de rețea cu ieșire
        ips.append(sk.getsockname()[0])
        sk.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.append(info[4][0])
    except OSError:
        pass
    bad = ("127.", "169.254.", "192.168.56.", "172.17.", "172.18.", "172.19.", "172.2", "172.3")
    out = []
    for ip in ips:
        if ip not in out and not ip.startswith(bad):
            out.append(ip)
    # hotspotul telefonului (Android 192.168.43.x / 192.168.x, iPhone 172.20.10.x) și Wi-Fi-ul obișnuit
    for ip in ips:
        if ip.startswith("172.20.10.") and ip not in out:
            out.insert(0, ip)
    return out or ["127.0.0.1"]


def lan_ip():
    return lan_ips()[0]


class Store:
    """Memoria serverului paginii: ultimul cadru de la telefon, imaginile live analizate și ce cameră live e pornită."""
    import threading as _t
    cond = _t.Condition()
    phone = (0, b"", 0.0)       # (număr, JPEG, când)
    live = {}                   # id cameră -> JPEG analizat
    activ = "live"              # camera live pornită: "live" (laptopul), "telefon" sau "" (niciuna)

    @classmethod
    def put_phone(cls, data):
        with cls.cond:
            n, _, last = cls.phone
            if time.time() - last > 5 and cls.activ != "telefon":
                cls.activ = "telefon"  # telefonul tocmai a pornit: el devine camera live, laptopul se oprește
            cls.phone = (n + 1, data, time.time())
            cls.cond.notify_all()


def serve_pages(port=5174, phone_port=5175):
    """Paginile din web/ pe portul analizei (5174, doar pe laptop) și, pentru telefon, pe HTTPS (5175, în rețeaua locală).
    Telefonul trimite imaginile camerei prin POST /api/telefon; analiza le citește din web/data/telefon_in.jpg."""
    import functools
    import ssl
    import threading
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def end_headers(self):
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            super().end_headers()

        def send_json(self, obj, code=200):
            body = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def send_bytes(self, data, ctype="image/jpeg", extra=None):
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path.startswith("/live/"):  # imaginea live analizată, din memorie
                data = Store.live.get(self.path[6:].split(".jpg")[0].split("?")[0])
                return self.send_bytes(data) if data else self.send_json({"eroare": "fără imagine"}, 404)
            if self.path.startswith("/api/control"):
                return self.send_json({"activ": Store.activ})
            if self.path.startswith("/api/telefon/next"):  # analiza cere următorul cadru de la telefon
                after = int((self.path.split("after=") + ["0"])[1].split("&")[0] or 0)
                with Store.cond:
                    Store.cond.wait_for(lambda: Store.phone[0] > after, timeout=1.5)
                    n, data, _ = Store.phone
                if n <= after or not data:
                    self.send_response(204); self.end_headers(); return
                return self.send_bytes(data, extra={"X-Seq": str(n)})
            if self.path.startswith("/api/lan"):
                ips = lan_ips()
                return self.send_json({"ip": ips[0], "url": f"https://{ips[0]}:{phone_port}/telefon.html",
                                       "urls": [f"https://{ip}:{phone_port}/telefon.html" for ip in ips],
                                       "cloud": f"{PHONE_PAGE}?c={self.code}"})
            return super().do_GET()

        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()

        def do_POST(self):
            local = self.client_address[0] in ("127.0.0.1", "::1")
            if self.path.startswith("/api/control"):  # butoanele din pagină: ce cameră live e pornită
                want = (self.path.split("activ=") + [""])[1].split("&")[0]
                if want in ("live", "telefon", ""):
                    Store.activ = want
                return self.send_json({"activ": Store.activ})
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0 or n > 6_000_000:
                return self.send_json({"eroare": "imagine prea mare"}, 413)
            data = self.rfile.read(n)
            if data[:2] != b"\xff\xd8":  # doar JPEG
                return self.send_json({"eroare": "nu e JPEG"}, 415)
            if self.path.startswith("/api/frame/") and local:  # analiza trimite imaginea live gata desenată
                Store.live[self.path[11:]] = data
                return self.send_json({"ok": True})
            if self.path.startswith("/api/telefon"):
                if Store.activ != "telefon" and time.time() - Store.phone[2] < 5:
                    return self.send_json({"stop": True})  # telefonul a fost oprit din pagină
                Store.put_phone(data)
                return self.send_json({"ok": True})
            return self.send_json({"eroare": "nu există"}, 404)

    import secrets
    code = secrets.token_hex(5)  # codul sesiunii: doar telefonul care a scanat codul QR trimite la laptopul ăsta
    threading.Thread(target=cloud_poller, args=(code,), daemon=True).start()
    threading.Thread(target=cloud_result_pusher, args=(code,), daemon=True).start()
    Handler.code = code
    root = os.path.abspath(os.path.join(HERE, "..", "web"))
    handler = functools.partial(Handler, directory=root)
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", port), handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        print(f"Pagina: http://localhost:{port}/video.html", flush=True)
    except OSError:
        print(f"Portul {port} e deja folosit (probabil de o analiză pornită înainte).", flush=True)
    try:
        ph = ThreadingHTTPServer(("0.0.0.0", phone_port), handler)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)  # camera telefonului merge doar pe HTTPS
        ctx.load_cert_chain(os.path.join(HERE, "certs", "qup-cert.pem"), os.path.join(HERE, "certs", "qup-key.pem"))
        ph.socket = ctx.wrap_socket(ph.socket, server_side=True)
        threading.Thread(target=ph.serve_forever, daemon=True).start()
        print(f"Telefon: https://{lan_ip()}:{phone_port}/telefon.html (codul QR e pe pagina video)", flush=True)
    except (OSError, ssl.SSLError) as e:
        print(f"Legătura cu telefonul nu a pornit: {e}", flush=True)


class PhoneCapture:
    """Ca o cameră OpenCV, dar ia cadrele trimise de telefon din memoria serverului paginii."""

    def __init__(self, path=None):
        self.seq = 0

    def isOpened(self):
        return True

    def get(self, prop):
        return {cv2.CAP_PROP_FRAME_WIDTH: 1280, cv2.CAP_PROP_FRAME_HEIGHT: 720}.get(prop, 0)

    def set(self, *a):
        return False

    def release(self):
        pass

    def read(self):
        import urllib.request
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:5174/api/telefon/next?after={self.seq}", timeout=3) as r:
                if r.status != 200:
                    return False, None
                self.seq = int(r.headers.get("X-Seq", self.seq + 1))
                img = cv2.imdecode(np.frombuffer(r.read(), np.uint8), cv2.IMREAD_COLOR)
                return (img is not None), img
        except Exception:
            time.sleep(0.2)
            return False, None


def supervise():
    """Pornește analiza ca proces separat și o repornește dacă se oprește (unele video-uri opresc OpenCV fără eroare)."""
    serve_pages()
    cmd = [sys.executable, os.path.abspath(__file__), *sys.argv[1:], "--child"]
    while True:
        started = time.time()
        try:
            code = subprocess.call(cmd)
        except KeyboardInterrupt:
            return
        print(f"Analiza s-a oprit (cod {code}). O repornesc...", flush=True)
        if time.time() - started < 3:
            time.sleep(3)  # dacă moare imediat, nu o repornim în buclă rapidă


if __name__ == "__main__":
    if "--child" in sys.argv or "--no-supervise" in sys.argv:
        if "--no-supervise" in sys.argv:
            sys.argv.remove("--no-supervise")
        main()
    else:
        supervise()
