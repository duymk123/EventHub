"""Xác minh JWT Keycloak (chữ ký JWK, issuer, hạn, audience) như các service Spring trong EventHub."""
from __future__ import annotations

import re
from dataclasses import dataclass

import jwt
from fastapi import Request

from .config import Settings
from .errors import ApiError

UUID_PATTERN = re.compile(r"^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$")
BUSINESS_ROLES = {"CUSTOMER", "ORGANIZER", "ADMIN"}


@dataclass(frozen=True)
class User:
    user_id: str
    role: str


class TokenVerifier:
    def __init__(self, settings: Settings):
        self.settings = settings
        # JWK tải lười và cache: service khởi động được khi Keycloak chưa chạy.
        self.jwks = jwt.PyJWKClient(settings.jwks_uri, cache_keys=True, lifespan=600, timeout=5)

    def _claims(self, request: Request) -> dict:
        header = request.headers.get("authorization", "")
        if not header.lower().startswith("bearer "):
            raise ApiError(401, "UNAUTHORIZED", "Authentication required")
        token = header[7:].strip()
        try:
            key = self.jwks.get_signing_key_from_jwt(token).key
            return jwt.decode(
                token, key, algorithms=["RS256"], issuer=self.settings.issuer,
                audience=self.settings.audience or None,
                options={"require": ["exp", "iss"], "verify_aud": bool(self.settings.audience)},
            )
        except jwt.PyJWKClientConnectionError as error:
            raise ApiError(503, "SERVICE_UNAVAILABLE", "Cannot verify token now") from error
        except jwt.PyJWTError as error:
            raise ApiError(401, "UNAUTHORIZED", "Invalid token") from error

    def user(self, request: Request) -> User:
        claims = self._claims(request)
        value: object = claims
        for part in self.settings.role_claim.split("."):
            value = value.get(part) if isinstance(value, dict) else None
        roles = {r for r in (value if isinstance(value, list) else [value]) if r in BUSINESS_ROLES}
        subject = claims.get("sub")
        if claims.get("azp") in self.settings.internal_clients or len(roles) != 1 \
                or not isinstance(subject, str) or not UUID_PATTERN.match(subject):
            raise ApiError(401, "UNAUTHORIZED", "Invalid token")
        return User(subject.lower(), roles.pop())

    def service(self, request: Request) -> str:
        """Chỉ token client_credentials của service trong INTERNAL_CLIENTS được gọi /internal/**."""
        claims = self._claims(request)
        client = claims.get("azp")
        if client not in self.settings.internal_clients:
            raise ApiError(403, "FORBIDDEN", "Access denied")
        return client
