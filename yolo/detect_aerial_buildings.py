"""Detect buildings in the project orthophoto with an aerial-imagery YOLO checkpoint."""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
from typing import Any

import rasterio
from ultralytics import YOLO


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_RASTER = PROJECT_ROOT / "data" / "raster" / "orthophoto_normalized.tif"
DEFAULT_PREVIEW = PROJECT_ROOT / "data" / "raster" / "orthophoto_preview.png"
DEFAULT_MODEL = PROJECT_ROOT / "aerial_building_yolo11s.pt"
DEFAULT_OUTPUT = PROJECT_ROOT / "data" / "detections"


def detect(raster_path: Path, preview_path: Path, model_path: Path,
           output_dir: Path, conf: float = 0.15, iou: float = 0.5,
           imgsz: int = 1280, device: str | None = None) -> list[dict[str, Any]]:
    if not raster_path.is_file():
        raise FileNotFoundError(f"Orthophoto GeoTIFF not found: {raster_path}")
    if not preview_path.is_file():
        raise FileNotFoundError(f"Inference preview not found: {preview_path}")
    if not model_path.is_file():
        raise FileNotFoundError(f"Aerial YOLO checkpoint not found: {model_path}")

    import cv2

    with rasterio.open(raster_path) as dataset:
        if dataset.crs is None or dataset.crs.to_epsg() != 4326:
            raise ValueError(f"Expected a GeoTIFF in EPSG:4326, got {dataset.crs}")
        raster_width, raster_height = dataset.width, dataset.height

    preview = cv2.imread(str(preview_path), cv2.IMREAD_COLOR)
    if preview is None:
        raise OSError(f"OpenCV could not read preview: {preview_path}")
    preview_height, preview_width = preview.shape[:2]
    sx = raster_width / preview_width
    sy = raster_height / preview_height

    model = YOLO(str(model_path))
    result = model.predict(source=preview, conf=conf, iou=iou, imgsz=imgsz,
                           device=device, verbose=False)[0]
    detections: list[dict[str, Any]] = []

    for index, (box, score, class_id) in enumerate(zip(
            result.boxes.xyxy.cpu().tolist(), result.boxes.conf.cpu().tolist(),
            result.boxes.cls.cpu().tolist()), start=1):
        px1, py1, px2, py2 = box
        x1, y1, x2, y2 = px1 * sx, py1 * sy, px2 * sx, py2 * sy
        raw_label = str(result.names[int(class_id)])
        label = "building" if raw_label.lower() in {"bina", "building", "buildings"} else raw_label
        item = {
            "id": index,
            "class_id": int(class_id),
            "label": label,
            "confidence": round(float(score), 6),
            "source_pass": "aerial-checkpoint",
            "bbox_xyxy": {
                "x_min": round(x1, 2), "y_min": round(y1, 2),
                "x_max": round(x2, 2), "y_max": round(y2, 2),
            },
            "bbox_xywh": {
                "x_center": round((x1 + x2) / 2, 2),
                "y_center": round((y1 + y2) / 2, 2),
                "width": round(x2 - x1, 2), "height": round(y2 - y1, 2),
            },
        }
        detections.append(item)

        color = (255, 80, 30)
        cv2.rectangle(preview, (round(px1), round(py1)), (round(px2), round(py2)), color, 3)
        cv2.putText(preview, f"{label} {score:.2f}",
                    (round(px1), max(22, round(py1) - 8)), cv2.FONT_HERSHEY_SIMPLEX,
                    0.7, color, 2, cv2.LINE_AA)

    output_dir.mkdir(parents=True, exist_ok=True)
    image_out = output_dir / "orthophoto_detections.jpg"
    if not cv2.imwrite(str(image_out), preview, [cv2.IMWRITE_JPEG_QUALITY, 92]):
        raise OSError(f"Could not write result image: {image_out}")

    payload = {
        "source_image": str(raster_path),
        "inference_image": str(preview_path),
        "model": str(model_path),
        "image_width": raster_width,
        "image_height": raster_height,
        "inference_width": preview_width,
        "inference_height": preview_height,
        "coordinate_note": "Bounding boxes are scaled from preview pixels to source GeoTIFF pixels.",
        "count": len(detections),
        "detections": detections,
    }
    (output_dir / "detections.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    fields = ["id", "class_id", "label", "confidence", "source_pass",
              "x_min", "y_min", "x_max", "y_max", "x_center", "y_center",
              "width", "height"]
    with (output_dir / "detections.csv").open("w", newline="", encoding="utf-8-sig") as file:
        writer = csv.DictWriter(file, fieldnames=fields)
        writer.writeheader()
        for item in detections:
            writer.writerow({
                "id": item["id"], "class_id": item["class_id"],
                "label": item["label"], "confidence": item["confidence"],
                "source_pass": item["source_pass"],
                **item["bbox_xyxy"], **item["bbox_xywh"],
            })

    print(f"Detected {len(detections)} buildings with {model_path.name}.")
    print(f"Preview result: {image_out}")
    print(f"Raster-pixel boxes: {output_dir / 'detections.json'}")
    return detections


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raster", type=Path, default=DEFAULT_RASTER)
    parser.add_argument("--preview", type=Path, default=DEFAULT_PREVIEW)
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--conf", type=float, default=0.15)
    parser.add_argument("--iou", type=float, default=0.5)
    parser.add_argument("--imgsz", type=int, default=1280)
    parser.add_argument("--device", default=None, help="cpu, 0, etc.; auto-selected by default")
    args = parser.parse_args()
    detect(args.raster, args.preview, args.model, args.output,
           args.conf, args.iou, args.imgsz, args.device)


if __name__ == "__main__":
    main()
