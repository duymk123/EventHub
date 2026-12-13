"""
Nhận diện khuôn mặt bằng ONNX Runtime trên CPU, không phụ thuộc gói insightface (khỏi phải biên dịch C++):

- Phát hiện mặt + 5 điểm mốc: SCRFD ``det_10g.onnx`` (gói buffalo_l của InsightFace).
- Embedding: ArcFace ``w600k_r50.onnx`` (cùng gói), 512 chiều, chuẩn hóa L2, so bằng cosine.
- Liveness thụ động: MiniFASNetV2 (scale 2.7) và MiniFASNetV1SE (scale 4.0) của Silent-Face-Anti-Spoofing,
  được chuyển sang ONNX lúc build Docker image (tools/export_minifasnet.py).

Giấy phép: model pretrained của InsightFace chỉ dùng phi thương mại (docs/plans/face-service.md §7.1).
"""
from __future__ import annotations

import os
from dataclasses import dataclass

import cv2
import numpy as np
import onnxruntime as ort

# Vị trí chuẩn của 5 điểm mốc (mắt trái, mắt phải, mũi, khóe miệng trái, phải) trên ảnh 112x112 của ArcFace.
ARCFACE_DST = np.array(
    [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]],
    dtype=np.float32,
)


@dataclass
class Face:
    box: np.ndarray        # x1, y1, x2, y2 trên ảnh gốc
    landmarks: np.ndarray  # 5 x 2
    score: float

    @property
    def size(self) -> float:
        return float(min(self.box[2] - self.box[0], self.box[3] - self.box[1]))


def _session(path: str) -> ort.InferenceSession:
    if not os.path.isfile(path):
        raise RuntimeError(f"Model file not found: {path}")
    options = ort.SessionOptions()
    options.intra_op_num_threads = max(1, (os.cpu_count() or 2) // 2)
    return ort.InferenceSession(path, sess_options=options, providers=["CPUExecutionProvider"])


def _nms(boxes: np.ndarray, scores: np.ndarray, threshold: float) -> list[int]:
    x1, y1, x2, y2 = boxes[:, 0], boxes[:, 1], boxes[:, 2], boxes[:, 3]
    areas = (x2 - x1 + 1) * (y2 - y1 + 1)
    order = scores.argsort()[::-1]
    keep: list[int] = []
    while order.size > 0:
        i = int(order[0])
        keep.append(i)
        xx1 = np.maximum(x1[i], x1[order[1:]])
        yy1 = np.maximum(y1[i], y1[order[1:]])
        xx2 = np.minimum(x2[i], x2[order[1:]])
        yy2 = np.minimum(y2[i], y2[order[1:]])
        inter = np.maximum(0.0, xx2 - xx1 + 1) * np.maximum(0.0, yy2 - yy1 + 1)
        overlap = inter / (areas[i] + areas[order[1:]] - inter)
        order = order[np.where(overlap <= threshold)[0] + 1]
    return keep


class Detector:
    """SCRFD 10G có điểm mốc: 9 output theo thứ tự [score × 3 stride, bbox × 3, kps × 3]."""

    STRIDES = (8, 16, 32)
    ANCHORS = 2

    def __init__(self, path: str, score_threshold: float = 0.5, nms_threshold: float = 0.4):
        self.session = _session(path)
        self.input_name = self.session.get_inputs()[0].name
        self.output_names = [o.name for o in self.session.get_outputs()]
        if len(self.output_names) != 9:
            raise RuntimeError("Expected SCRFD model with keypoints (9 outputs)")
        self.size = 640
        self.score_threshold = score_threshold
        self.nms_threshold = nms_threshold
        self._centers: dict[int, np.ndarray] = {}

    def _anchor_centers(self, stride: int) -> np.ndarray:
        if stride not in self._centers:
            n = self.size // stride
            grid = np.stack(np.mgrid[:n, :n][::-1], axis=-1).astype(np.float32)
            centers = (grid * stride).reshape(-1, 2)
            self._centers[stride] = np.repeat(centers, self.ANCHORS, axis=0)
        return self._centers[stride]

    def detect(self, image: np.ndarray) -> list[Face]:
        h, w = image.shape[:2]
        if h / w > 1:
            new_h, new_w = self.size, max(1, int(self.size * w / h))
        else:
            new_w, new_h = self.size, max(1, int(self.size * h / w))
        scale = new_h / h
        canvas = np.zeros((self.size, self.size, 3), dtype=np.uint8)
        canvas[:new_h, :new_w] = cv2.resize(image, (new_w, new_h))
        blob = cv2.dnn.blobFromImage(canvas, 1.0 / 128, (self.size, self.size), (127.5, 127.5, 127.5), swapRB=True)
        outputs = self.session.run(self.output_names, {self.input_name: blob})

        all_scores, all_boxes, all_kps = [], [], []
        for i, stride in enumerate(self.STRIDES):
            scores = outputs[i].reshape(-1)
            boxes = outputs[i + 3].reshape(-1, 4) * stride
            kps = outputs[i + 6].reshape(-1, 10) * stride
            centers = self._anchor_centers(stride)
            keep = np.where(scores >= self.score_threshold)[0]
            if keep.size == 0:
                continue
            c = centers[keep]
            b = boxes[keep]
            all_boxes.append(np.stack([c[:, 0] - b[:, 0], c[:, 1] - b[:, 1], c[:, 0] + b[:, 2], c[:, 1] + b[:, 3]], -1))
            k = kps[keep].reshape(-1, 5, 2) + c[:, None, :]
            all_kps.append(k)
            all_scores.append(scores[keep])
        if not all_scores:
            return []
        scores = np.concatenate(all_scores)
        boxes = np.concatenate(all_boxes) / scale
        kps = np.concatenate(all_kps) / scale
        keep = _nms(boxes, scores, self.nms_threshold)
        return [Face(box=boxes[i], landmarks=kps[i], score=float(scores[i])) for i in keep]


def _similarity_transform(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    """Umeyama: phép đồng dạng (xoay, co giãn đều, tịnh tiến) đưa src về dst theo bình phương tối thiểu."""
    src_mean, dst_mean = src.mean(axis=0), dst.mean(axis=0)
    src_c, dst_c = src - src_mean, dst - dst_mean
    cov = dst_c.T @ src_c / src.shape[0]
    u, s, vt = np.linalg.svd(cov)
    d = np.ones(2)
    if np.linalg.det(cov) < 0:
        d[1] = -1
    rotation = u @ np.diag(d) @ vt
    scale = (s * d).sum() / src_c.var(axis=0).sum()
    matrix = np.zeros((2, 3), dtype=np.float32)
    matrix[:, :2] = scale * rotation
    matrix[:, 2] = dst_mean - scale * rotation @ src_mean
    return matrix


def align(image: np.ndarray, landmarks: np.ndarray) -> np.ndarray:
    matrix = _similarity_transform(landmarks.astype(np.float32), ARCFACE_DST)
    return cv2.warpAffine(image, matrix, (112, 112), borderValue=0.0)


class Recognizer:
    def __init__(self, path: str):
        self.session = _session(path)
        self.input_name = self.session.get_inputs()[0].name

    def embed(self, aligned: np.ndarray) -> np.ndarray:
        """Cộng embedding của ảnh và ảnh lật ngang (flip test-time augmentation, cách InsightFace đánh giá model):
        bớt nhạy với tư thế nghiêng và ánh sáng lệch một bên, tăng điểm cùng người mà không cần huấn luyện lại."""
        # Chạy từng ảnh: model khai báo output batch 1, chạy batch 2 thì ONNX Runtime cảnh báo mỗi lần gọi.
        vector = np.zeros(512, dtype=np.float32)
        for face in (aligned, cv2.flip(aligned, 1)):
            blob = cv2.dnn.blobFromImage(face, 1.0 / 127.5, (112, 112), (127.5, 127.5, 127.5), swapRB=True)
            vector += self.session.run(None, {self.input_name: blob})[0][0].astype(np.float32)
        return vector / np.linalg.norm(vector)


def _crop_for_liveness(image: np.ndarray, box: np.ndarray, scale: float, out: int = 80) -> np.ndarray:
    """Cắt vùng quanh mặt rộng gấp ``scale`` lần theo cách CropImage của Silent-Face-Anti-Spoofing."""
    src_h, src_w = image.shape[:2]
    x, y = float(box[0]), float(box[1])
    box_w, box_h = float(box[2] - box[0]), float(box[3] - box[1])
    scale = min((src_h - 1) / box_h, min((src_w - 1) / box_w, scale))
    new_w, new_h = box_w * scale, box_h * scale
    cx, cy = x + box_w / 2, y + box_h / 2
    left, top = cx - new_w / 2, cy - new_h / 2
    right, bottom = cx + new_w / 2, cy + new_h / 2
    if left < 0:
        right -= left
        left = 0
    if top < 0:
        bottom -= top
        top = 0
    if right > src_w - 1:
        left -= right - src_w + 1
        right = src_w - 1
    if bottom > src_h - 1:
        top -= bottom - src_h + 1
        bottom = src_h - 1
    crop = image[int(top):int(bottom) + 1, int(left):int(right) + 1]
    return cv2.resize(crop, (out, out))


class LivenessChecker:
    """Trung bình xác suất "mặt thật" (lớp 1) của hai model; đầu vào BGR 80x80, không chuẩn hóa."""

    MODELS = (("minifasnet_v2_2.7.onnx", 2.7), ("minifasnet_v1se_4.0.onnx", 4.0))

    def __init__(self, model_dir: str):
        self.models = []
        for name, scale in self.MODELS:
            session = _session(os.path.join(model_dir, name))
            self.models.append((session, session.get_inputs()[0].name, scale))

    def score(self, image: np.ndarray, box: np.ndarray) -> float:
        total = 0.0
        for session, input_name, scale in self.models:
            crop = _crop_for_liveness(image, box, scale)
            tensor = crop.transpose(2, 0, 1)[None].astype(np.float32)
            logits = session.run(None, {input_name: tensor})[0][0].astype(np.float64)
            probs = np.exp(logits - logits.max())
            probs /= probs.sum()
            total += float(probs[1])
        return total / len(self.models)


@dataclass
class Analysis:
    """Kết quả phân tích một ảnh. reason khác None nghĩa là ảnh không dùng được.

    detail chỉ để ghi log khi hiệu chỉnh (vì sao LOW_QUALITY: small/blurry/pose), không trả ra ngoài."""
    reason: str | None
    embedding: np.ndarray | None = None
    liveness: float | None = None
    quality: float | None = None
    detail: str | None = None
    face_size: float | None = None
    sharpness: float | None = None


def enhance(image: np.ndarray) -> np.ndarray:
    """Cân bằng sáng cục bộ (CLAHE trên kênh L của Lab) cho ảnh tối hoặc ngược sáng."""
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    lab[:, :, 0] = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(lab[:, :, 0])
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)


def _brightness(image: np.ndarray, box: np.ndarray) -> float:
    h, w = image.shape[:2]
    x1, y1 = max(0, int(box[0])), max(0, int(box[1]))
    x2, y2 = min(w, int(box[2])), min(h, int(box[3]))
    if x2 <= x1 or y2 <= y1:
        return 255.0
    return float(cv2.cvtColor(image[y1:y2, x1:x2], cv2.COLOR_BGR2GRAY).mean())


class FaceEngine:
    # Laplacian variance của mặt đã căn 112x112 dưới mức này là nhòe (rung tay, lấy nét sai).
    MIN_SHARPNESS = 10.0
    # Mặt tối hơn mức này (0–255) thì lấy embedding trên ảnh đã cân bằng sáng.
    DARK_FACE = 70.0

    def __init__(self, model_dir: str, liveness_enabled: bool, min_face_size: int, liveness_threshold: float):
        self.detector = Detector(os.path.join(model_dir, "det_10g.onnx"))
        self.recognizer = Recognizer(os.path.join(model_dir, "w600k_r50.onnx"))
        self.liveness = LivenessChecker(model_dir) if liveness_enabled else None
        self.min_face_size = min_face_size
        self.liveness_threshold = liveness_threshold

    @staticmethod
    def decode(data: bytes) -> np.ndarray | None:
        image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
        if image is None or image.shape[0] < 64 or image.shape[1] < 64:
            return None
        # Ảnh quá lớn chỉ làm chậm: thu về cạnh dài 1280.
        longest = max(image.shape[:2])
        if longest > 1280:
            ratio = 1280 / longest
            image = cv2.resize(image, (int(image.shape[1] * ratio), int(image.shape[0] * ratio)))
        return image

    def _faces(self, image: np.ndarray) -> list[Face]:
        faces = sorted(self.detector.detect(image), key=lambda f: f.size, reverse=True)
        # Mặt quá nhỏ ở hậu cảnh không tính.
        return [f for f in faces if f.size >= self.min_face_size * 0.5]

    def analyze(self, data: bytes, check_liveness: bool = True) -> Analysis:
        image = self.decode(data)
        if image is None:
            return Analysis("INVALID_IMAGE")
        faces = self._faces(image)
        enhanced = None
        if not faces:
            # Phòng tối hoặc đứng ngược sáng: SCRFD hay bỏ sót, thử lại trên ảnh đã cân bằng sáng.
            enhanced = enhance(image)
            faces = self._faces(enhanced)
        if not faces:
            return Analysis("NO_FACE")
        face = faces[0]
        # Hai mặt gần cỡ nhau thì không biết ai đứng trước camera.
        if len(faces) > 1 and faces[1].size >= face.size * 0.7:
            return Analysis("MULTIPLE_FACES", face_size=face.size)
        if face.size < self.min_face_size:
            return Analysis("LOW_QUALITY", detail="small", face_size=face.size)
        if not self._frontal(face.landmarks):
            return Analysis("LOW_QUALITY", detail="pose", face_size=face.size)
        source = image
        if _brightness(image, face.box) < self.DARK_FACE:
            source = enhanced if enhanced is not None else enhance(image)
        aligned = align(source, face.landmarks)
        sharpness = float(cv2.Laplacian(cv2.cvtColor(aligned, cv2.COLOR_BGR2GRAY), cv2.CV_64F).var())
        if sharpness < self.MIN_SHARPNESS:
            return Analysis("LOW_QUALITY", detail="blurry", face_size=face.size, sharpness=sharpness)
        liveness = None
        if self.liveness is not None and check_liveness:
            # Liveness luôn chấm trên ảnh gốc: model học trên ảnh camera chưa qua xử lý.
            liveness = self.liveness.score(image, face.box)
            if liveness < self.liveness_threshold:
                return Analysis("LIVENESS_FAILED", liveness=liveness, face_size=face.size, sharpness=sharpness)
        quality = min(1.0, face.score * min(1.0, sharpness / 100))
        return Analysis(None, self.recognizer.embed(aligned), liveness, quality,
                        face_size=face.size, sharpness=sharpness)

    @staticmethod
    def _frontal(landmarks: np.ndarray) -> bool:
        """Mũi lệch khỏi giữa hai mắt quá nửa khoảng cách hai mắt nghĩa là quay ngang quá nhiều."""
        left_eye, right_eye, nose = landmarks[0], landmarks[1], landmarks[2]
        eye_distance = float(np.linalg.norm(right_eye - left_eye))
        if eye_distance < 1:
            return False
        offset = abs(float(nose[0] - (left_eye[0] + right_eye[0]) / 2)) / eye_distance
        return offset <= 0.5
