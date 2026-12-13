"""Tạo ảnh thử từ ảnh nhóm t1.jpg (ảnh mẫu trong repo InsightFace). Chạy bên trong container face-service
(có sẵn OpenCV và model phát hiện mặt): python -I prep_faces.py <thư mục có t1.jpg> <thư mục ra>.

Mỗi người Pn trong ảnh nhóm cho 3 ảnh đăng ký (Pn_0..Pn_2: gốc, sáng hơn, xoay 4 độ) và 1 ảnh "ở cổng" (Pn_gate:
khung rộng hơn, nền thật, xoay -3 độ, tối hơn). Thêm group.jpg (nhiều người), blank.jpg (không có mặt) và spoof.jpg
(mặt cắt sát dán lên nền xám phẳng, giống ảnh in giơ trước camera: liveness rất thấp)."""
import os
import sys

import cv2
import numpy as np

sys.path.insert(0, "/app")
from app.vision import Detector  # noqa: E402

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
detector = Detector("/models/det_10g.onnx")


def save(name, image):
    cv2.imwrite(os.path.join(out, name), image, [cv2.IMWRITE_JPEG_QUALITY, 92])


def crop_face(image, face, margin, size):
    x1, y1, x2, y2 = face.box
    cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
    half = max(x2 - x1, y2 - y1) * (0.5 + margin)
    a, b = int(max(0, cx - half)), int(max(0, cy - half))
    c, d = int(min(image.shape[1], cx + half)), int(min(image.shape[0], cy + half))
    crop = image[b:d, a:c]
    scale = size / max(crop.shape[:2])
    return cv2.resize(crop, (int(crop.shape[1] * scale), int(crop.shape[0] * scale)), interpolation=cv2.INTER_CUBIC)


def rotate(image, angle):
    h, w = image.shape[:2]
    matrix = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(image, matrix, (w, h), borderMode=cv2.BORDER_REFLECT)


group = cv2.imread(os.path.join(src, "t1.jpg"))
faces = sorted(detector.detect(group), key=lambda f: f.size, reverse=True)
print("faces in group photo:", len(faces))
for i, face in enumerate(faces):
    base = crop_face(group, face, margin=0.6, size=440)
    save(f"P{i}_0.jpg", base)
    save(f"P{i}_1.jpg", cv2.convertScaleAbs(base, alpha=1.1, beta=12))
    save(f"P{i}_2.jpg", rotate(base, 4))
    gate = crop_face(group, face, margin=0.75, size=480)
    save(f"P{i}_gate.jpg", rotate(cv2.convertScaleAbs(gate, alpha=0.92, beta=-8), -3))
save("group.jpg", group)
spoof = np.full((480, 640, 3), 128, np.uint8)
patch = crop_face(group, faces[2], margin=0.05, size=220)
spoof[130:130 + patch.shape[0], 210:210 + patch.shape[1]] = patch
save("spoof.jpg", spoof)
save("blank.jpg", np.full((480, 640, 3), 200, np.uint8))
