"""Cấu hình đọc từ biến môi trường, cùng tên với docker-compose.yml. Giá trị mặc định cho chạy local."""
import base64
import os
from dataclasses import dataclass


def _env(name: str, default: str) -> str:
    value = os.environ.get(name)
    return value if value not in (None, "") else default


def _bool(name: str, default: bool) -> bool:
    return _env(name, "true" if default else "false").strip().lower() in ("1", "true", "yes")


@dataclass(frozen=True)
class Settings:
    db_host: str
    db_port: int
    db_name: str
    db_user: str
    db_password: str

    issuer: str
    jwks_uri: str
    audience: str
    role_claim: str
    internal_clients: frozenset[str]

    embedding_key: bytes
    consent_version: str

    model_dir: str
    model_version: str
    liveness_enabled: bool

    match_threshold: float
    match_margin: float
    liveness_threshold: float
    enroll_consistency: float
    duplicate_check: bool
    min_face_size: int
    max_image_bytes: int
    max_candidates: int


def load() -> Settings:
    key = base64.b64decode(_env("FACE_EMBEDDING_KEY", ""))
    if len(key) != 32:
        raise RuntimeError("FACE_EMBEDDING_KEY must be 32 bytes, base64 encoded")
    clients = frozenset(c.strip() for c in _env("INTERNAL_CLIENTS", "eventhub-ticket-service").split(",") if c.strip())
    return Settings(
        db_host=_env("DB_HOST", "localhost"),
        db_port=int(_env("DB_PORT", "3306")),
        db_name=_env("DB_NAME", "eventhub_face"),
        db_user=_env("DB_USERNAME", "root"),
        db_password=_env("DB_PASSWORD", "root"),
        issuer=_env("KEYCLOAK_ISSUER", "http://localhost:8180/realms/eventhub"),
        jwks_uri=_env("KEYCLOAK_JWK_SET_URI",
                      "http://localhost:8180/realms/eventhub/protocol/openid-connect/certs"),
        # Mapper eventhub-api-audience của realm thêm aud này vào mọi token; để trống thì không kiểm tra.
        audience=_env("EVENTHUB_JWT_AUDIENCE", "eventhub-api"),
        role_claim=_env("EVENTHUB_ROLE_CLAIM", "realm_access.roles"),
        internal_clients=clients,
        embedding_key=key,
        consent_version=_env("FACE_CONSENT_VERSION", "2026-12-v1"),
        model_dir=_env("FACE_MODEL_DIR", "/models"),
        model_version=_env("FACE_MODEL_VERSION", "buffalo_l-w600k_r50"),
        liveness_enabled=_bool("FACE_LIVENESS_ENABLED", True),
        match_threshold=float(_env("FACE_MATCH_THRESHOLD", "0.40")),
        match_margin=float(_env("FACE_MATCH_MARGIN", "0.06")),
        liveness_threshold=float(_env("FACE_LIVENESS_THRESHOLD", "0.60")),
        enroll_consistency=float(_env("FACE_ENROLL_CONSISTENCY", "0.60")),
        duplicate_check=_bool("FACE_DUPLICATE_CHECK", True),
        min_face_size=int(_env("FACE_MIN_SIZE", "80")),
        max_image_bytes=int(_env("FACE_MAX_IMAGE_BYTES", str(2 * 1024 * 1024))),
        max_candidates=int(_env("FACE_MAX_CANDIDATES", "50000")),
    )
