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


def write_atomic_json(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, path)


def write_atomic_jpg(path, img):
    tmp = path + ".tmp.jpg"
    cv2.imwrite(tmp, img, [cv2.IMWRITE_JPEG_QUALITY, 78])
    os.replace(tmp, path)


class Detector:
    def __init__(self, kind, model, conf, person_size=0.075):
        self.conf = conf
        self.person_size = person_size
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
        if self.kind == "sus":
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


def privacy_frame(frame, zones, feet, width=640):
    """Imagine mică și ușor estompată: se văd siluetele și câte un punct pe persoană, nu fețele."""
    h, w = frame.shape[:2]
    s = width / w
    small = cv2.resize(frame, (width, int(h * s)), interpolation=cv2.INTER_AREA)
    # Estompare ușoară (fețele nu se recunosc, siluetele se văd) și puțin mai întunecat, ca punctele să iasă în evidență.
    soft = cv2.GaussianBlur(small, (0, 0), max(2.0, width / 220))
    soft = cv2.convertScaleAbs(soft, alpha=0.8, beta=0)
    overlay = soft.copy()
    for z in zones:
        pts = (z["pts"] * s).astype(np.int32)
        cv2.polylines(overlay, [pts], True, (166, 230, 46), 1, cv2.LINE_AA)
    soft = cv2.addWeighted(overlay, 0.6, soft, 0.4, 0)
    for z in zones:
        x, y = (z["pts"] * s).astype(np.int32).min(axis=0)
        label = z["name"].encode("ascii", "ignore").decode() or z["key"]
        cv2.putText(soft, label, (int(x) + 8, int(y) + 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(soft, label, (int(x) + 8, int(y) + 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (166, 230, 46), 1, cv2.LINE_AA)
    r = max(4, int(width / 100))
    for x, y in feet:
        c = (int(x * s), int(y * s))
        cv2.circle(soft, c, r, (250, 139, 167), -1, cv2.LINE_AA)
        cv2.circle(soft, c, r, (255, 255, 255), 1, cv2.LINE_AA)
    return soft


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True, help="fișier video sau index de cameră (0, 1, ...)")
    ap.add_argument("--zones", default=os.path.join(HERE, "zones.json"))
    ap.add_argument("--detector", default="auto", choices=["auto", "yolo", "hog", "sus"])
    ap.add_argument("--model", default="yolov8n.pt", help="modelul YOLO (se descarcă singur prima dată)")
    ap.add_argument("--every", type=float, default=1.0, help="la câte secunde se scrie rezultatul")
    ap.add_argument("--conf", type=float, default=0.35)
    ap.add_argument("--no-preview", action="store_true", help="fără fereastra OpenCV (pagina web arată imaginea)")
    ap.add_argument("--child", action="store_true", help=argparse.SUPPRESS)
    ap.add_argument("--din-scurtatura", action="store_true", help=argparse.SUPPRESS)
    args = ap.parse_args()

    source = int(args.source) if args.source.isdigit() else args.source
    cap = cv2.VideoCapture(source)
    if not cap.isOpened():
        raise SystemExit(f"Nu pot deschide sursa: {args.source}")
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 1280
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 720
    zones = load_zones(args.zones, width, height)
    with open(args.zones, encoding="utf-8") as f:
        zcfg = json.load(f)
    kind = args.detector if args.detector != "auto" else zcfg.get("detector", "auto")
    det = Detector(kind, args.model, args.conf, zcfg.get("person_size", 0.075))
    os.makedirs(WEB_DATA, exist_ok=True)
    out_json = os.path.join(WEB_DATA, "live_counts.json")
    out_jpg = os.path.join(WEB_DATA, "live_frame.jpg")
    print(f"Detector: {det.kind} · sursa: {args.source} · {width}x{height}")

    # Unele fișiere video opresc OpenCV fără eroare la ultimul cadru, așa că reluăm clipul puțin înainte de final.
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) if isinstance(source, str) else 0
    read_in_clip = 0
    history = deque(maxlen=180)
    try:  # după o repornire, păstrăm graficul ultimelor minute
        with open(out_json, encoding="utf-8") as f:
            prev = json.load(f)
        if time.time() - prev.get("timestamp", 0) < 60:
            history.extend(prev.get("history", []))
    except Exception:
        pass
    last_write, frames, t0 = 0.0, 0, time.time()
    while True:
        if total > 10 and read_in_clip >= total - 5:
            cap.release()
            cap = cv2.VideoCapture(source)
            read_in_clip = 0
        ok, frame = cap.read()
        read_in_clip += 1
        if not ok:
            read_in_clip = 0
            if isinstance(source, str):  # video terminat: îl redeschidem și îl luăm de la capăt
                cap.release()
                cap = cv2.VideoCapture(source)
                ok, frame = cap.read()
                if not ok:
                    raise SystemExit(f"Nu mai pot citi video-ul: {args.source}")
            else:
                break
        frames += 1
        feet = det.feet(frame)
        counts = {z["key"]: 0 for z in zones}
        for p in feet:
            for z in zones:
                if cv2.pointPolygonTest(z["pts"], p, False) >= 0:
                    counts[z["key"]] += 1

        now = time.time()
        if now - last_write >= args.every:
            fps = frames / max(0.001, now - t0)
            frames, t0, last_write = 0, now, now
            history.append({"t": round(now, 1), "detected": len(feet), "zones": counts})
            data = {
                "timestamp": now,
                "source": os.path.basename(str(args.source)) if isinstance(source, str) else f"camera {source}",
                "detector": det.kind,
                "fps": round(fps, 1),
                "detected": len(feet),
                "zones": {
                    z["key"]: {
                        "name": z["name"],
                        "people": counts[z["key"]],
                        "density": round(counts[z["key"]] / z["m2"], 2) if z.get("m2") else None,
                    }
                    for z in zones
                },
                "history": list(history),
            }
            write_atomic_json(out_json, data)
            write_atomic_jpg(out_jpg, privacy_frame(frame, zones, feet))
            print(json.dumps({k: v["people"] for k, v in data["zones"].items()}, ensure_ascii=False), f"· {fps:.1f} cadre/s")

        if not args.no_preview:
            view = privacy_frame(frame, zones, feet, width=960)
            cv2.imshow("Crowd Analytics - analiza video (q pentru iesire)", view)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break

    cap.release()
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
