# Chạy từ thư mục gốc EventHub: docker build -f face-service/Dockerfile -t eventhub/face-service .
# Model được tải và chuyển đổi lúc build, không tải lúc chạy.

# ---- Model nhận diện: SCRFD + ArcFace trong gói buffalo_l của InsightFace (chỉ dùng phi thương mại).
FROM python:3.12-slim AS models
COPY face-service/tools/fetch.py /tmp/fetch.py
ARG BUFFALO_L_SHA256=80ffe37d8a5940d59a7384c201a2a38d4741f2f3c51eef46ebb28218a7b0ca2f
RUN python /tmp/fetch.py https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_l.zip \
    "$BUFFALO_L_SHA256" /models det_10g.onnx w600k_r50.onnx

# ---- Model liveness: MiniFASNet (.pth, Apache-2.0) chuyển sang ONNX bằng PyTorch CPU, chỉ ở stage này.
FROM python:3.12-slim AS liveness
RUN pip install --no-cache-dir torch==2.5.1 --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir "numpy<2.2" onnx==1.17.0
COPY face-service/tools/fetch.py /tmp/fetch.py
# Mã nguồn kiến trúc + trọng số .pth ở một commit cố định của repo (zip GitHub, không cần git).
ARG SFAS_COMMIT=b6d5f04ad78778917853b25c778acef6d5626d15
ARG SFAS_SHA256=801e5afc49c587566ea55833d47c7c9ec12a7b5823031c4eecd6c6ca99131474
RUN python /tmp/fetch.py https://github.com/minivision-ai/Silent-Face-Anti-Spoofing/archive/$SFAS_COMMIT.zip \
    "$SFAS_SHA256" /tmp/sfas src/ resources/anti_spoof_models/
COPY face-service/tools/export_minifasnet.py /tmp/export_minifasnet.py
RUN python /tmp/export_minifasnet.py /tmp/sfas /models

# ---- Runtime: chỉ ONNX Runtime CPU.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 FACE_MODEL_DIR=/models
WORKDIR /app
COPY face-service/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=models /models /models
COPY --from=liveness /models /models
COPY face-service/app ./app
COPY face-service/migrations ./migrations
EXPOSE 8080
# Một worker: cache embedding nằm trong RAM của process (docs/plans/face-service.md §7.3).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080", "--workers", "1", "--no-server-header"]
