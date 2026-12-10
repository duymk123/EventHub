# Chạy từ thư mục gốc EventHub: docker build -f face-service/Dockerfile -t eventhub/face-service .
# Model được tải và chuyển đổi lúc build, không tải lúc chạy.

# ---- Model nhận diện: SCRFD + ArcFace trong gói buffalo_l của InsightFace (chỉ dùng phi thương mại).
FROM python:3.12-slim AS models
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /tmp/models
RUN curl -fsSL -o buffalo_l.zip https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_l.zip \
    && unzip -j buffalo_l.zip det_10g.onnx w600k_r50.onnx -d /models \
    && rm buffalo_l.zip

# ---- Model liveness: MiniFASNet (.pth, Apache-2.0) chuyển sang ONNX bằng PyTorch CPU, chỉ ở stage này.
FROM python:3.12-slim AS liveness
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir torch==2.5.1 --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir "numpy<2.2" onnx==1.17.0
RUN git clone --depth 1 https://github.com/minivision-ai/Silent-Face-Anti-Spoofing.git /tmp/sfas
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
