"""
Hiệu chỉnh ngưỡng nhận diện trên ảnh chụp bằng chính camera sẽ dùng (laptop, điện thoại ở cổng).

Model ArcFace/SCRFD/MiniFASNet đã huấn luyện sẵn trên hàng triệu ảnh; với vài chục người, huấn luyện lại chỉ làm
model tệ đi. Việc cần làm là đo điểm trên ảnh thật rồi chọn ngưỡng FACE_MATCH_THRESHOLD, FACE_LIVENESS_THRESHOLD.

Chuẩn bị thư mục, mỗi người một thư mục con, mỗi người ≥ 3 ảnh chụp ở các lúc/ánh sáng khác nhau:

    faces/
      an/    1.jpg 2.jpg 3.jpg ...
      binh/  1.jpg 2.jpg ...
      _spoof/   (tùy chọn) ảnh chụp lại màn hình điện thoại / ảnh in, để đo liveness

Chạy trong container face-service (có sẵn model), từ thư mục gốc repo:

    docker compose cp face-service/tools/calibrate.py face-service:/tmp/calibrate.py
    docker compose cp faces face-service:/tmp/faces
    docker compose exec face-service python -I /tmp/calibrate.py /tmp/faces

Script tắt ngưỡng liveness khi đo (để thấy điểm của mọi ảnh) rồi in: lý do từng ảnh hỏng, phân bố điểm cùng người
và khác người, tỉ lệ nhận sai/từ chối sai ở từng ngưỡng, và ngưỡng gợi ý.
"""
import itertools
import os
import sys

import numpy as np

sys.path.insert(0, "/app")
from app.vision import FaceEngine  # noqa: E402

SPOOF = "_spoof"


def main(root: str) -> None:
    model_dir = os.environ.get("FACE_MODEL_DIR", "/models")
    min_size = int(os.environ.get("FACE_MIN_SIZE", "80"))
    engine = FaceEngine(model_dir, liveness_enabled=True, min_face_size=min_size, liveness_threshold=0.0)

    embeddings: dict[str, list[np.ndarray]] = {}
    real_live, spoof_live = [], []
    for person in sorted(os.listdir(root)):
        folder = os.path.join(root, person)
        if not os.path.isdir(folder):
            continue
        for name in sorted(os.listdir(folder)):
            with open(os.path.join(folder, name), "rb") as f:
                a = engine.analyze(f.read())
            live = "-" if a.liveness is None else f"{a.liveness:.2f}"
            size = "-" if a.face_size is None else f"{a.face_size:.0f}px"
            status = a.reason + (f"/{a.detail}" if a.detail else "") if a.reason else "ok"
            print(f"{person + '/' + name:<32} {status:<20} face={size:<7} liveness={live}")
            if a.liveness is not None:
                (spoof_live if person == SPOOF else real_live).append(a.liveness)
            if a.embedding is not None and person != SPOOF:
                embeddings.setdefault(person, []).append(a.embedding)

    people = {p: v for p, v in embeddings.items() if len(v) >= 2}
    if len(people) < 2:
        print("\nCần ít nhất 2 người, mỗi người ≥ 2 ảnh dùng được, để đo điểm nhận diện.")
    else:
        # Mô phỏng đúng cách hệ thống chạy: ảnh đầu của mỗi người là "đăng ký", các ảnh còn lại là "ở cổng".
        templates = {}
        for p, v in people.items():
            t = np.sum(v[:min(3, len(v) - 1)], axis=0)
            templates[p] = t / np.linalg.norm(t)
        genuine, impostor = [], []
        for p, v in people.items():
            for e in v[min(3, len(v) - 1):]:
                genuine.append(float(templates[p] @ e))
                impostor.extend(float(templates[q] @ e) for q in people if q != p)
        same_pairs = [float(a @ b) for v in people.values() for a, b in itertools.combinations(v, 2)]
        print(f"\nCùng người (mẫu đăng ký vs ảnh cổng): n={len(genuine)} min={min(genuine):.3f} "
              f"median={np.median(genuine):.3f}  | mọi cặp cùng người min={min(same_pairs):.3f}")
        print(f"Khác người:                            n={len(impostor)} max={max(impostor):.3f} "
              f"median={np.median(impostor):.3f}")
        print("\nngưỡng  từ-chối-sai(FRR)  nhận-sai(FAR)")
        for t in np.arange(0.25, 0.61, 0.05):
            frr = np.mean(np.asarray(genuine) < t)
            far = np.mean(np.asarray(impostor) >= t)
            print(f"  {t:.2f}        {frr:6.1%}         {far:6.1%}")
        # Gợi ý: cao hơn điểm khác người cao nhất 0,15 (người lạ ngoài bộ ảnh có thể giống hơn), không dưới 0,30.
        # Ngưỡng thấp giữ được người thật khi ánh sáng ở cổng khác lúc đăng ký.
        suggestion = max(0.30, max(impostor) + 0.15)
        print(f"\nGợi ý FACE_MATCH_THRESHOLD ≈ {suggestion:.2f}")
        if suggestion >= min(genuine):
            print("Cảnh báo: có ảnh cùng người điểm thấp hơn ngưỡng gợi ý. Xem lại ảnh đó (tối, nghiêng, nhòe?) "
                  "hoặc đăng ký lại ở nơi đủ sáng.")

    if real_live:
        print(f"\nLiveness ảnh thật: min={min(real_live):.2f} p10={np.percentile(real_live, 10):.2f} "
              f"median={np.median(real_live):.2f}")
        if spoof_live:
            print(f"Liveness ảnh giả:  max={max(spoof_live):.2f} median={np.median(spoof_live):.2f}")
            print(f"Gợi ý FACE_LIVENESS_THRESHOLD ≈ {(max(spoof_live) + np.percentile(real_live, 10)) / 2:.2f} "
                  "(nếu ảnh giả cao hơn ảnh thật thì liveness thụ động không phân biệt được camera này)")
        else:
            print(f"Gợi ý FACE_LIVENESS_THRESHOLD ≤ {max(0.3, np.percentile(real_live, 10) - 0.05):.2f} "
                  "(thêm thư mục _spoof để đo phía ảnh giả)")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python -I calibrate.py <thư mục ảnh>")
    main(sys.argv[1])
