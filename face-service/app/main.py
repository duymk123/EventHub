"""
face-service: đăng ký khuôn mặt (opt-in) và nhận diện cho cổng soát vé. Thiết kế: docs/plans/face-service.md.

- /api/v1/faces/me        khách tự xem/đăng ký/xóa khuôn mặt (JWT CUSTOMER, qua Gateway)
- /internal/faces/identify ticket-service hỏi "ảnh này là user nào trong danh sách ứng viên" (client_credentials)

Không lưu và không ghi log ảnh, embedding. Service không biết vé/sự kiện; ticket-service quyết định check-in.
"""
from __future__ import annotations

import json
import logging
import os
import time
import uuid
from contextlib import asynccontextmanager
from typing import Annotated

import numpy as np
import pymysql
from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import config
from .errors import ApiError, respond
from .security import TokenVerifier
from .store import FaceStore
from .vision import FaceEngine

log = logging.getLogger("face-service")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s - %(message)s")

MIGRATIONS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "migrations")
# Lý do ảnh không dùng được → mã lỗi khi đăng ký (cổng soát vé do ticket-service tự đổi lý do thành mã lỗi).
IMAGE_REASONS = {"INVALID_IMAGE", "NO_FACE", "MULTIPLE_FACES", "LOW_QUALITY"}
# Frontend chụp 5 khung liên tiếp khi đăng ký bằng camera; tải ảnh lên tối đa 3 ảnh.
MAX_ENROLL_IMAGES = 5
MAX_UPLOAD_IMAGES = 3


def _describe(analyses) -> str:
    """Tóm tắt lý do ảnh hỏng cho log hiệu chỉnh ngưỡng (không có ảnh hay embedding)."""
    parts = []
    for a in analyses:
        bits = [a.reason + (f"/{a.detail}" if a.detail else "")]
        if a.face_size is not None:
            bits.append(f"size={a.face_size:.0f}")
        if a.sharpness is not None:
            bits.append(f"sharp={a.sharpness:.0f}")
        if a.liveness is not None:
            bits.append(f"live={a.liveness:.2f}")
        parts.append(" ".join(bits))
    return "[" + "; ".join(parts) + "]"


class State:
    settings: config.Settings
    store: FaceStore
    engine: FaceEngine
    verifier: TokenVerifier


state = State()


@asynccontextmanager
async def lifespan(_: FastAPI):
    state.settings = config.load()
    state.store = FaceStore(state.settings)
    for attempt in range(1, 31):
        try:
            state.store.migrate(MIGRATIONS)
            break
        except pymysql.err.OperationalError as error:  # MySQL chưa sẵn sàng: thử lại trong ~60 giây.
            if attempt == 30:
                raise
            log.warning("Database not ready (%s), retrying", type(error).__name__)
            time.sleep(2)
    count = state.store.load_cache()
    state.engine = FaceEngine(state.settings.model_dir, state.settings.liveness_enabled,
                              state.settings.min_face_size, state.settings.liveness_threshold)
    state.verifier = TokenVerifier(state.settings)
    log.info("face-service ready: %d profiles, model %s, liveness %s", count, state.settings.model_version,
             "on" if state.settings.liveness_enabled else "OFF")
    yield


app = FastAPI(title="EventHub face-service", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.exception_handler(ApiError)
async def handle_api_error(request: Request, error: ApiError):
    return respond(request, error.status, error.code, error.message)


@app.exception_handler(RequestValidationError)
async def handle_validation(request: Request, error: RequestValidationError):
    first = error.errors()[0] if error.errors() else {}
    field = ".".join(str(p) for p in first.get("loc", [])[1:]) or "request"
    return respond(request, 400, "VALIDATION_ERROR", f"{field}: {first.get('msg', 'invalid')}")


@app.exception_handler(StarletteHTTPException)
async def handle_http(request: Request, error: StarletteHTTPException):
    if error.status_code == 405:
        return respond(request, 405, "METHOD_NOT_ALLOWED", "Method not allowed")
    return respond(request, 404, "NOT_FOUND", "Resource not found")


@app.exception_handler(Exception)
async def handle_unexpected(request: Request, error: Exception):
    log.error("Unexpected error on %s: %s", request.url.path, type(error).__name__, exc_info=error)
    return respond(request, 500, "INTERNAL_ERROR", "Unexpected error")


def _read(upload: UploadFile) -> bytes:
    data = upload.file.read(state.settings.max_image_bytes + 1)
    if not data or len(data) > state.settings.max_image_bytes:
        raise ApiError(400, "FACE_IMAGE_INVALID", "Image is empty or larger than allowed")
    return data


def _customer(request: Request):
    user = state.verifier.user(request)
    if user.role != "CUSTOMER":
        raise ApiError(403, "FORBIDDEN", "Access denied")
    return user


@app.get("/health")
def health():
    return {"status": "UP"}


# ---------------------------------------------------------------------- khách tự quản lý khuôn mặt
@app.get("/api/v1/faces/me")
def get_mine(request: Request):
    user = _customer(request)
    profile = state.store.get(user.user_id)
    return {
        "enrolled": profile is not None,
        "enrolledAt": profile.enrolled_at.isoformat() + "Z" if profile else None,
        "consentVersion": profile.consent_version if profile else None,
        "modelVersion": profile.model_version if profile else None,
        "currentConsentVersion": state.settings.consent_version,
    }


@app.post("/api/v1/faces/me", status_code=201)
def enroll(request: Request,
           images: Annotated[list[UploadFile], File()],
           livenessImage: Annotated[UploadFile | None, File()] = None,
           enrollmentSource: Annotated[str, Form()] = "CAMERA",
           consent: Annotated[str, Form()] = "",
           consentVersion: Annotated[str, Form()] = ""):
    user = _customer(request)
    settings = state.settings
    if consent.strip().lower() != "true" or consentVersion != settings.consent_version:
        raise ApiError(400, "FACE_CONSENT_REQUIRED", "Consent to the current version is required")
    if enrollmentSource not in {"CAMERA", "UPLOAD"}:
        raise ApiError(400, "VALIDATION_ERROR", "enrollmentSource: must be CAMERA or UPLOAD")
    limit = MAX_ENROLL_IMAGES if enrollmentSource == "CAMERA" else MAX_UPLOAD_IMAGES
    if not 1 <= len(images) <= limit:
        raise ApiError(400, "VALIDATION_ERROR", f"images: between 1 and {limit} images are required")

    # Camera chụp liên tiếp nhiều khung: khung chớp mắt, nhòe hay liveness thấp thì bỏ, chỉ cần 2 khung tốt.
    # Ảnh tải lên do người dùng tự chọn nên ảnh nào cũng phải đạt, để họ biết cần đổi ảnh.
    needed = 2 if enrollmentSource == "CAMERA" and len(images) > 2 else len(images)
    # Ảnh camera cần liveness. Ảnh tải lên chỉ kiểm chất lượng/khuôn mặt; check-in ở cổng sẽ kiểm người thật.
    check_liveness = enrollmentSource == "CAMERA" and livenessImage is None
    vectors, qualities, rejected = [], [], []
    for upload in images:
        analysis = state.engine.analyze(_read(upload), check_liveness=check_liveness)
        if analysis.reason:
            rejected.append(analysis)
            continue
        vectors.append(analysis.embedding)
        qualities.append(analysis.quality or 0.0)
    log.info("enroll frames=%d usable=%d rejected=%s", len(images), len(vectors), _describe(rejected))
    if len(vectors) < needed:
        reasons = [a.reason for a in rejected]
        # Liveness chỉ là lý do khi mọi khung hỏng đều vì liveness; còn lại báo ảnh chưa đạt để người dùng chụp lại.
        if reasons and all(r == "LIVENESS_FAILED" for r in reasons):
            raise ApiError(400, "FACE_LIVENESS_FAILED", "Liveness check failed")
        reason = max(set(reasons), key=reasons.count) if reasons else "LOW_QUALITY"
        raise ApiError(400, "FACE_IMAGE_INVALID", f"Face image rejected: {reason}")

    if livenessImage is not None:
        live_analysis = state.engine.analyze(_read(livenessImage))
        if live_analysis.reason == "LIVENESS_FAILED":
            raise ApiError(400, "FACE_LIVENESS_FAILED", "Liveness check failed")
        if live_analysis.reason:
            raise ApiError(400, "FACE_IMAGE_INVALID", f"Face image rejected: {live_analysis.reason}")
        vectors.append(live_analysis.embedding)
        qualities.append(live_analysis.quality or 0.0)

    stacked = np.stack(vectors)
    similarity = stacked @ stacked.T
    if len(vectors) > 1 and float(similarity[np.triu_indices(len(vectors), 1)].min()) < settings.enroll_consistency:
        raise ApiError(400, "FACE_IMAGE_INVALID", "Face image rejected: INCONSISTENT")
    # Khung nét hơn đóng góp nhiều hơn vào embedding mẫu.
    weights = np.asarray(qualities, dtype=np.float32) + 0.1
    mean = (stacked * weights[:, None]).sum(axis=0)
    mean /= np.linalg.norm(mean)

    if settings.duplicate_check:
        ids, gallery = state.store.gallery()
        if ids:
            scores = gallery @ mean
            for other, score in zip(ids, scores):
                if other != user.user_id and float(score) >= settings.match_threshold:
                    raise ApiError(409, "FACE_ALREADY_ENROLLED", "This face is already enrolled by another account")

    profile = state.store.save(user.user_id, mean, float(np.mean(qualities)), consentVersion)
    log.info("Face enrolled for user %s", user.user_id)
    return {"enrolledAt": profile.enrolled_at.isoformat() + "Z", "modelVersion": profile.model_version}


@app.delete("/api/v1/faces/me", status_code=204)
def remove(request: Request):
    user = _customer(request)
    state.store.delete(user.user_id)
    log.info("Face profile deleted for user %s", user.user_id)
    return Response(status_code=204)


# ---------------------------------------------------------------------- ticket-service hỏi khi soát vé
@app.post("/internal/faces/identify")
def identify(request: Request,
             image: Annotated[UploadFile, File()],
             payload: Annotated[str, Form(alias="request")]):
    state.verifier.service(request)
    settings = state.settings
    try:
        candidates = json.loads(payload).get("candidateUserIds")
        candidates = [str(uuid.UUID(str(c))) for c in candidates]
    except (ValueError, TypeError, AttributeError):
        raise ApiError(400, "VALIDATION_ERROR", "request.candidateUserIds: must be a list of UUID")
    if len(candidates) > settings.max_candidates:
        raise ApiError(400, "VALIDATION_ERROR", f"request.candidateUserIds: at most {settings.max_candidates}")

    started = time.perf_counter()
    result = _identify(_read(image), candidates)
    # Điểm số chỉ ghi ở log server (không trả qua ticket-service khi không khớp) để hiệu chỉnh ngưỡng trên camera thật.
    log.info("identify candidates=%d matched=%s reason=%s score=%s second=%s liveness=%s detail=%s took=%dms",
             len(candidates), result["matched"], result["reason"], result["score"], result["secondScore"],
             result["liveness"], result.pop("_detail", None), (time.perf_counter() - started) * 1000)
    return JSONResponse(result)


def _identify(data: bytes, candidates: list[str]) -> dict:
    settings = state.settings
    result = {"matched": False, "userId": None, "score": None, "secondScore": None, "liveness": None,
              "reason": None, "modelVersion": settings.model_version}
    ids, gallery = state.store.gallery(candidates)
    if not ids:
        result["reason"] = "NO_ENROLLED_CANDIDATE"
        return result
    analysis = state.engine.analyze(data)
    result["liveness"] = None if analysis.liveness is None else round(analysis.liveness, 4)
    if analysis.reason:
        result["reason"] = analysis.reason
        result["_detail"] = _describe([analysis])
        return result
    scores = gallery @ analysis.embedding
    order = np.argsort(scores)[::-1]
    best = float(scores[order[0]])
    second = float(scores[order[1]]) if len(order) > 1 else None
    result["score"] = round(best, 4)
    result["secondScore"] = None if second is None else round(second, 4)
    if best < settings.match_threshold:
        result["reason"] = "BELOW_THRESHOLD"
    elif second is not None and best - second < settings.match_margin:
        result["reason"] = "AMBIGUOUS"
    else:
        result["matched"] = True
        result["userId"] = ids[int(order[0])]
    return result
