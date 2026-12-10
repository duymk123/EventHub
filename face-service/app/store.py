"""
Lưu hồ sơ khuôn mặt trong MySQL eventhub_face và cache toàn bộ embedding đang hiệu lực trong RAM.

- Chỉ lưu embedding đã mã hóa AES-256-GCM (AAD = user_id, nên không chép ciphertext sang user khác được); không
  bao giờ lưu ảnh.
- Hồ sơ có model_version khác model hiện hành bị coi như chưa đăng ký (embedding hai model không so được).
- Chỉ chạy một instance: cache RAM cập nhật ngay khi enroll/xóa.
"""
from __future__ import annotations

import os
import threading
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

import numpy as np
import pymysql
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .config import Settings

EMBEDDING_DIM = 512


@dataclass
class Profile:
    user_id: str
    enrolled_at: datetime
    consent_version: str
    model_version: str


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)


class FaceStore:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.cipher = AESGCM(settings.embedding_key)
        self.lock = threading.Lock()
        self.cache: dict[str, np.ndarray] = {}

    def _connect(self, database: bool = True):
        return pymysql.connect(
            host=self.settings.db_host, port=self.settings.db_port, user=self.settings.db_user,
            password=self.settings.db_password, database=self.settings.db_name if database else None,
            charset="utf8mb4", autocommit=False, connect_timeout=5,
        )

    # ------------------------------------------------------------------ migration + cache
    def migrate(self, directory: str) -> None:
        """Chạy các file V<n>__*.sql chưa chạy, theo thứ tự số; mỗi file một transaction ghi schema_migrations."""
        conn = self._connect(database=False)
        try:
            with conn.cursor() as cur:
                cur.execute(f"CREATE DATABASE IF NOT EXISTS `{self.settings.db_name}` CHARACTER SET utf8mb4")
            conn.commit()
        finally:
            conn.close()
        conn = self._connect()
        try:
            with conn.cursor() as cur:
                cur.execute("CREATE TABLE IF NOT EXISTS schema_migrations ("
                            "version INT PRIMARY KEY, script VARCHAR(200) NOT NULL, applied_at TIMESTAMP NOT NULL)")
                cur.execute("SELECT version FROM schema_migrations")
                applied = {row[0] for row in cur.fetchall()}
            conn.commit()
            scripts = sorted((int(f[1:f.index("__")]), f) for f in os.listdir(directory)
                             if f.startswith("V") and f.endswith(".sql"))
            for version, script in scripts:
                if version in applied:
                    continue
                with open(os.path.join(directory, script), encoding="utf-8") as handle:
                    # Bỏ dòng comment "--" trước khi tách theo ";" (comment có thể chứa dấu chấm phẩy).
                    body = "\n".join(line for line in handle if not line.lstrip().startswith("--"))
                statements = [s.strip() for s in body.split(";") if s.strip()]
                with conn.cursor() as cur:
                    for statement in statements:
                        cur.execute(statement)
                    cur.execute("INSERT INTO schema_migrations (version, script, applied_at) VALUES (%s, %s, %s)",
                                (version, script, _now()))
                conn.commit()
        finally:
            conn.close()

    def load_cache(self) -> int:
        conn = self._connect()
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT user_id, embedding_enc FROM face_profiles WHERE model_version = %s",
                            (self.settings.model_version,))
                rows = cur.fetchall()
        finally:
            conn.close()
        cache = {user_id: self._decrypt(user_id, blob) for user_id, blob in rows}
        with self.lock:
            self.cache = cache
        return len(cache)

    # ------------------------------------------------------------------ mã hóa
    def _encrypt(self, user_id: str, vector: np.ndarray) -> bytes:
        nonce = os.urandom(12)
        return nonce + self.cipher.encrypt(nonce, vector.astype("<f4").tobytes(), user_id.encode())

    def _decrypt(self, user_id: str, blob: bytes) -> np.ndarray:
        plain = self.cipher.decrypt(blob[:12], blob[12:], user_id.encode())
        return np.frombuffer(plain, dtype="<f4").copy()

    # ------------------------------------------------------------------ hồ sơ
    def get(self, user_id: str) -> Profile | None:
        conn = self._connect()
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT enrolled_at, consent_version, model_version FROM face_profiles "
                            "WHERE user_id = %s AND model_version = %s", (user_id, self.settings.model_version))
                row = cur.fetchone()
        finally:
            conn.close()
        return Profile(user_id, row[0], row[1], row[2]) if row else None

    def save(self, user_id: str, vector: np.ndarray, quality: float, consent_version: str) -> Profile:
        now = _now()
        conn = self._connect()
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT 1 FROM face_profiles WHERE user_id = %s FOR UPDATE", (user_id,))
                existed = cur.fetchone() is not None
                cur.execute(
                    "INSERT INTO face_profiles (user_id, embedding_enc, model_version, quality_score, consent_version,"
                    " consented_at, enrolled_at, updated_at) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)"
                    " ON DUPLICATE KEY UPDATE embedding_enc = VALUES(embedding_enc),"
                    " model_version = VALUES(model_version), quality_score = VALUES(quality_score),"
                    " consent_version = VALUES(consent_version), consented_at = VALUES(consented_at),"
                    " enrolled_at = VALUES(enrolled_at), updated_at = VALUES(updated_at)",
                    (user_id, self._encrypt(user_id, vector), self.settings.model_version, round(quality, 4),
                     consent_version, now, now, now))
                self._log(cur, user_id, "RE_ENROLL" if existed else "ENROLL", consent_version, now)
            conn.commit()
        finally:
            conn.close()
        with self.lock:
            self.cache[user_id] = vector.astype(np.float32)
        return Profile(user_id, now, consent_version, self.settings.model_version)

    def delete(self, user_id: str) -> None:
        # Xóa khỏi cache trước: từ lúc này cổng không còn nhận ra người này, kể cả khi ghi DB lỗi.
        with self.lock:
            self.cache.pop(user_id, None)
        conn = self._connect()
        try:
            with conn.cursor() as cur:
                deleted = cur.execute("DELETE FROM face_profiles WHERE user_id = %s", (user_id,))
                if deleted:
                    self._log(cur, user_id, "DELETE", None, _now())
            conn.commit()
        finally:
            conn.close()

    @staticmethod
    def _log(cur, user_id: str, action: str, consent_version: str | None, at: datetime) -> None:
        cur.execute("INSERT INTO face_consent_log (id, user_id, action, consent_version, occurred_at)"
                    " VALUES (%s, %s, %s, %s, %s)", (str(uuid.uuid4()), user_id, action, consent_version, at))

    # ------------------------------------------------------------------ so khớp
    def gallery(self, user_ids: list[str] | None = None) -> tuple[list[str], np.ndarray]:
        """Embedding của các user đã đăng ký; None = tất cả (kiểm tra trùng mặt khi đăng ký)."""
        with self.lock:
            if user_ids is None:
                items = list(self.cache.items())
            else:
                items = [(u, self.cache[u]) for u in dict.fromkeys(user_ids) if u in self.cache]
        if not items:
            return [], np.zeros((0, EMBEDDING_DIM), dtype=np.float32)
        return [u for u, _ in items], np.stack([v for _, v in items])
