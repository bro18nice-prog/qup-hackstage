"""Detecția persoanelor pe un video real și numărarea lor pe zone.

Nu salvează imagini și nu identifică pe nimeni: păstrează doar câte persoane sunt în fiecare zonă.
Rezultatul se scrie în web/data/live_counts.json, iar dashboard-ul îl afișează ca „Sursă video reală”.

Exemple:
  python detect.py --source crowd.mp4
  python detect.py --source 0            # webcam / cameră USB
  python detect.py --source crowd.mp4 --no-preview
"""
import argparse
import json
import os
import time

import cv2
import numpy as np
from ultralytics import YOLO

HERE = os.path.dirname(os.path.abspath(__file__))


def load_zones(path, width, height):
    with open(path, encoding="utf-8") as f:
        cfg = json.load(f)
    zones = []
    for key, z in cfg["zones"].items():
        # Poligoanele sunt în coordonate relative (0–1), deci merg pe orice rezoluție.
        pts = np.array([[int(x * width), int(y * height)] for x, y in z["polygon"]], dtype=np.int32)
        zones.append({"key": key, "name": z.get("name", key), "m2": z.get("m2"), "pts": pts})
    return zones


def write_atomic(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True, help="fișier video sau index de cameră (0, 1, ...)")
    ap.add_argument("--zones", default=os.path.join(HERE, "zones.json"))
    ap.add_argument("--model", default="yolov8n.pt", help="modelul de detecție (se descarcă singur prima dată)")
    ap.add_argument("--out", default=os.path.join(HERE, "..", "web", "data", "live_counts.json"))
    ap.add_argument("--every", type=float, default=1.0, help="la câte secunde se scrie rezultatul")
    ap.add_argument("--conf", type=float, default=0.35)
    ap.add_argument("--no-preview", action="store_true")
    args = ap.parse_args()

    source = int(args.source) if args.source.isdigit() else args.source
    cap = cv2.VideoCapture(source)
    if not cap.isOpened():
        raise SystemExit(f"Nu pot deschide sursa: {args.source}")
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    zones = load_zones(args.zones, width, height)
    model = YOLO(args.model)
    os.makedirs(os.path.dirname(args.out), exist_ok=True)

    last_write = 0.0
    while True:
        ok, frame = cap.read()
        if not ok:
            if isinstance(source, str):  # video terminat: îl luăm de la capăt pentru demo
                cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                continue
            break

        result = model(frame, classes=[0], conf=args.conf, verbose=False)[0]  # clasa 0 = persoană
        counts = {z["key"]: 0 for z in zones}
        feet = []
        for box in result.boxes.xyxy.cpu().numpy():
            x1, y1, x2, y2 = box[:4]
            p = (float((x1 + x2) / 2), float(y2))  # punctul de la picioare
            feet.append(p)
            for z in zones:
                if cv2.pointPolygonTest(z["pts"], p, False) >= 0:
                    counts[z["key"]] += 1

        now = time.time()
        if now - last_write >= args.every:
            last_write = now
            data = {
                "timestamp": now,
                "source": os.path.basename(str(args.source)),
                "detected": len(feet),
                "zones": {
                    z["key"]: {
                        "name": z["name"],
                        "people": counts[z["key"]],
                        "density": round(counts[z["key"]] / z["m2"], 2) if z.get("m2") else None,
                    }
                    for z in zones
                },
            }
            write_atomic(args.out, data)
            print(json.dumps({k: v["people"] for k, v in data["zones"].items()}, ensure_ascii=False))

        if not args.no_preview:
            view = frame.copy()
            for z in zones:
                cv2.polylines(view, [z["pts"]], True, (166, 230, 46), 2)
                x, y = z["pts"][0]
                cv2.putText(view, f'{z["name"]}: {counts[z["key"]]}', (int(x) + 6, int(y) + 22),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.7, (166, 230, 46), 2)
            for p in feet:  # doar un punct per persoană, fără cadre în jurul fețelor
                cv2.circle(view, (int(p[0]), int(p[1])), 5, (250, 139, 167), -1)
            cv2.imshow("Crowd Pulse - detectie (q pentru iesire)", view)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
