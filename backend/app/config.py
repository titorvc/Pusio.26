"""Configuración centralizada y reglas de negocio de Pusio.26."""

from __future__ import annotations

import math
import os
from dataclasses import dataclass, field


RESTRICTED_VOTER_MESSAGE = (
    "Tu cuenta está en modo solo lectura y votación. "
    "Podrás recuperar el acceso completo de miembro tras una disculpa sincera y una acción de reparación "
    "(el organizador puede reactivarlo en 1 clic)."
)

DEFAULT_ADMIN_EMAILS = {
    "titorvc08@gmail.com",
    "roberto.vargas99@outlook.com",
}

DEFAULT_RESTRICTED_EMAILS = {
    "ayorasuasteandresmiguel@gmail.com",
}


NON_EDIBLE_KEYWORDS = (
    "laptop",
    "controlador",
    "bocina",
    "sonido",
    "consola",
    "switch",
    "nintendo",
    "proyector",
    "hdmi",
    "dock",
    "cable",
    "extensión",
    "extension",
    "multicontacto",
    "control",
    "mando",
    "equipo",
    "material principal",
    "accesorios",
    "coordinación",
    "coordinacion",
    "montaje",
    "hielera",
    "micrófono",
    "microfono",
    "juego de mesa",
)


def is_non_edible_supply(name: str, explicit_flag: bool = False) -> bool:
    """Equipos, coordinación y montaje nunca cuentan como gasto ($0)."""
    if explicit_flag:
        return True
    low = (name or "").strip().lower()
    return any(kw in low for kw in NON_EDIBLE_KEYWORDS)


FIXED_QUORUM_VOTES = 5
FIXED_REJECT_VOTES = 5


def compute_quorum_threshold(confirmed_count: int) -> int:
    """Quórum democrático fijo en 5 votos netos (casi 50% del grupo)."""
    return FIXED_QUORUM_VOTES


def vote_progress_tier(net_votes: int) -> str:
    """
    Escala exacta por voto (quórum = 5):
    - 0 votos  : 'stone'    (sin color)
    - 1 voto   : 'green'    (verde)
    - 2 votos  : 'mandarin' (mandarina)
    - 3 votos  : 'indigo'   (índigo)
    - 4 votos  : 'gold'     (dorado)
    - 5+ votos : 'ruby'     (rojo intenso = Confirmada)
    """
    if net_votes <= 0:
        return "stone"
    if net_votes == 1:
        return "green"
    if net_votes == 2:
        return "mandarin"
    if net_votes == 3:
        return "indigo"
    if net_votes == 4:
        return "gold"
    return "ruby"


def chromatic_progress_tier(pct: float) -> str:
    """
    Escala Edición Joya (6 niveles, de menor a mayor):
    - 'stone'      : 0%       (Neutro Perla)
    - 'green'      : 1%–24%   (Verde Hoja)
    - 'mandarin'   : 25%–49%  (Mandarina)
    - 'indigo'     : 50%–74%  (Índigo)
    - 'gold'       : 75%–99%  (Dorado)
    - 'ruby'       : >=100%   (Rubí Rosado — Máximo)
    """
    if pct <= 0:
        return "stone"
    if pct < 25:
        return "green"
    if pct < 50:
        return "mandarin"
    if pct < 75:
        return "indigo"
    if pct < 100:
        return "gold"
    return "ruby"


@dataclass(frozen=True)
class Settings:
    supabase_url: str = field(default_factory=lambda: os.getenv("SUPABASE_URL", "").strip())
    supabase_jwt_secret: str = field(default_factory=lambda: os.getenv("SUPABASE_JWT_SECRET", "").strip())
    database_url: str = field(default_factory=lambda: os.getenv("DATABASE_URL", "").strip())
    gemini_api_key: str = field(default_factory=lambda: os.getenv("GEMINI_API_KEY", "").strip())
    storage_backend: str = field(default_factory=lambda: os.getenv("STORAGE_BACKEND", "memory").strip().lower())
    allowed_origins: list[str] = field(
        default_factory=lambda: [
            o.strip()
            for o in os.getenv(
                "ALLOWED_ORIGINS",
                "http://127.0.0.1:5173,http://localhost:5173,https://titorvc.github.io",
            ).split(",")
            if o.strip()
        ]
    )
    restricted_vote_limit_per_min: int = 10
    member_req_limit_per_min: int = 60


def get_settings() -> Settings:
    return Settings()
