# Nhận diện công trình từ ảnh trực giao bằng YOLO

Luồng chạy dùng checkpoint YOLO11s đã huấn luyện trên ảnh hàng không NAIP, phù hợp hơn với ảnh chụp từ trên xuống so với checkpoint YOLO-World tổng quát trước đây. Checkpoint nhận diện lớp building; trong file kết quả nhãn được chuẩn hóa thành `building`.

Checkpoint và thông tin nguồn: [building-detection-aerial-yolo11s](https://huggingface.co/mvdelibas/building-detection-aerial-yolo11s). Model card ghi checkpoint được fine-tune trên ảnh NAIP của Mỹ, với nhãn footprint từ OpenStreetMap. Model được phát hành theo AGPL-3.0; giữ thông tin ghi công OpenStreetMap khi phân phối model hoặc sản phẩm từ model.

## Chạy toàn bộ luồng

Mở PowerShell ở thư mục `GIS_AI_Project`:

```powershell
python yolo\detect_orthophoto.py
python spatial\coordinate_transform.py
```

Lệnh đầu chạy checkpoint trên `data/raster/orthophoto_preview.png` ở `imgsz=1280`, sau đó scale bbox về pixel của `orthophoto_normalized.tif`. Lệnh hai dùng transform của GeoTIFF để chuyển bbox sang EPSG:4326 và ghi GeoJSON cho WebGIS.

Mở hoặc tải lại WebGIS tại `http://localhost:5500/frontend/`.

## Tham số nhận diện

Có thể đổi confidence, kích thước inference hoặc device:

```powershell
python yolo\detect_orthophoto.py --conf 0.15 --imgsz 1280 --device 0
```

Dùng `--device cpu` nếu muốn chạy CPU. Mặc định Ultralytics tự chọn thiết bị.

## File kết quả

- `data/detections/detections.json`: bbox theo pixel của GeoTIFF gốc.
- `data/detections/detections.csv`: cùng bbox ở dạng bảng.
- `data/detections/orthophoto_detections.jpg`: preview có bbox do YOLO dự đoán.
- `data/spatial_output/detections.geojson`: bbox đã chuyển sang GPS và được WebGIS tải.

Checkpoint gốc được huấn luyện trên ảnh hàng không NAIP khoảng 0,6 m/pixel. Kết quả có thể khác trên orthophoto UAV; kiểm tra bbox trên dữ liệu dự án trước khi dùng trong báo cáo.
