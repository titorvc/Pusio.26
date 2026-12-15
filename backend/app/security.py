"""Verificación JWT de Supabase, RBAC dinámico y rate-limiting para Pusio.26."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Callable

import jwt
from fastapi import Depends, HTTPException, Request, status

from .config import RESTRICTED_VOTER_MESSAGE, Settings, get_settings


@dataclass
class AuthenticatedUser:
    email: str
    name: str
    role: str  # 'admin' | 'member' | 'restricted_voter'


class SlidingWindowRateLimiter:
    """Rate limiter en memoria thread-safe por clave (email + bucket) en ventana de 60s."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, max_requests: int, window_seconds: int = 60) -> None:
        with self._lock:
            now = time.monotonic()
            bucket = self._hits[key]
            while bucket and (now - bucket[0]) > window_seconds:
                bucket.popleft()
            if len(bucket) >= max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Demasiadas solicitudes en poco tiempo. Espera un momento e intenta de nuevo.",
                )
            bucket.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


rate_limiter = SlidingWindowRateLimiter()


_jwks_lock = threading.Lock()
_jwks_clients: dict[str, jwt.PyJWKClient] = {}


def decode_supabase_jwt(token: str, settings: Settings) -> dict:
    try:
        header = jwt.get_unverified_header(token)
        alg = str(header.get("alg") or "HS256").upper()
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Token malformado: {exc}",
        ) from exc

    # Tokens asimétricos (ES256 / RS256) emitidos por Supabase Auth -> verificar vía JWKS oficial
    if alg in ("ES256", "RS256") and settings.supabase_url:
        jwks_url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
        with _jwks_lock:
            client = _jwks_clients.get(jwks_url)
            if client is None:
                client = jwt.PyJWKClient(jwks_url)
                _jwks_clients[jwks_url] = client
        try:
            signing_key = client.get_signing_key_from_jwt(token)
            return jwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                options={"verify_aud": False},
            )
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Sesión inválida o expirada ({alg}): {exc}",
            ) from exc

    # Tokens simétricos HS256 -> verificar con SUPABASE_JWT_SECRET
    if not settings.supabase_jwt_secret:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="SUPABASE_JWT_SECRET no configurado en el servidor.",
        )
    try:
        return jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            options={"verify_aud": False},
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Sesión inválida o expirada: {exc}",
        ) from exc


def build_auth_dependencies(get_repo: Callable):
    """Construye dependencias FastAPI enlazadas al repositorio activo."""

    def require_auth(
        request: Request,
        settings: Settings = Depends(get_settings),
    ) -> AuthenticatedUser:
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Inicia sesión con Google para acceder a Pusio.26.",
            )
        token = auth_header.removeprefix("Bearer ").strip()
        if not token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token vacío. Inicia sesión con Google.",
            )

        claims = decode_supabase_jwt(token, settings)
        email = str(claims.get("email") or "").strip().lower()
        if not email:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="El token no contiene correo electrónico válido.",
            )

        repo = get_repo()
        user_row = repo.get_user_by_email(email)
        if not user_row:
            repo.log_audit(
                actor_email=email,
                actor_role="unauthorized",
                action="auth_rejected_not_whitelisted",
                target_type="auth",
                target_id=email,
                allowed=False,
                detail={"path": request.url.path},
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tu correo no está en la lista de invitados autorizados de Pusio.26.",
            )

        return AuthenticatedUser(
            email=user_row["email"],
            name=user_row["name"],
            role=user_row["role"],
        )

    def require_member_or_admin(
        request: Request,
        user: AuthenticatedUser = Depends(require_auth),
    ) -> AuthenticatedUser:
        if user.role == "restricted_voter":
            repo = get_repo()
            repo.log_audit(
                actor_email=user.email,
                actor_role=user.role,
                action="blocked_write_attempt",
                target_type="http",
                target_id=f"{request.method} {request.url.path}",
                allowed=False,
                detail={"reason": "restricted_voter"},
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=RESTRICTED_VOTER_MESSAGE,
            )
        if user.role not in ("member", "admin"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="No tienes permisos para esta acción.",
            )
        return user

    def require_admin(
        request: Request,
        user: AuthenticatedUser = Depends(require_auth),
    ) -> AuthenticatedUser:
        if user.role != "admin":
            repo = get_repo()
            repo.log_audit(
                actor_email=user.email,
                actor_role=user.role,
                action="blocked_admin_attempt",
                target_type="http",
                target_id=f"{request.method} {request.url.path}",
                allowed=False,
                detail={"reason": "admin_only"},
            )
            detail = (
                RESTRICTED_VOTER_MESSAGE
                if user.role == "restricted_voter"
                else "Solo el organizador (Admin) puede realizar esta acción."
            )
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)
        return user

    def enforce_vote_rate_limit(
        user: AuthenticatedUser = Depends(require_auth),
        settings: Settings = Depends(get_settings),
    ) -> AuthenticatedUser:
        limit = (
            settings.restricted_vote_limit_per_min
            if user.role == "restricted_voter"
            else settings.member_req_limit_per_min
        )
        rate_limiter.check(f"vote:{user.email}", max_requests=limit, window_seconds=60)
        return user

    return require_auth, require_member_or_admin, require_admin, enforce_vote_rate_limit
