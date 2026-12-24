import os
from dataclasses import dataclass, field


def database_url() -> str:
    # Explicit fallback for a local demo, never presented as PostgreSQL.
    return os.environ.get("DATABASE_URL", "sqlite:///./runaway.db")


def parse_origins(raw: str) -> tuple[str, ...]:
    """Comma-separated list of exact origins. A wildcard is refused, not silently ignored."""
    origins = []
    for item in raw.split(","):
        origin = item.strip().rstrip("/")
        if not origin:
            continue
        if "*" in origin:
            raise ValueError("CORS_ORIGINS ne doit pas contenir « * » : listez les origines exactes.")
        if not origin.startswith(("http://", "https://")) or origin.count("/") != 2:
            raise ValueError(f"Origine CORS invalide : {origin!r} (attendu : https://domaine[:port], sans chemin).")
        origins.append(origin)
    return tuple(origins)


def _float(name: str, default: float, minimum: float = 0.0) -> float:
    value = float(os.environ.get(name) or default)
    if value < minimum:
        raise ValueError(f"{name} doit valoir au moins {minimum}.")
    return value


def _choice(name: str, default: str, allowed: tuple[str, ...]) -> str:
    value = (os.environ.get(name) or default).strip().lower()
    if value not in allowed:
        raise ValueError(f"{name} doit valoir {' ou '.join(allowed)}.")
    return value


def _int(name: str, default: int, minimum: int = 1) -> int:
    value = int(os.environ.get(name) or default)
    if value < minimum:
        raise ValueError(f"{name} doit valoir au moins {minimum}.")
    return value


@dataclass(frozen=True)
class Settings:
    # Empty by default: the Vite proxy serves the API on the same origin, no CORS needed.
    cors_origins: tuple[str, ...] = ()
    # Trip creations (POST /trips and POST /trips/example share the quota).
    creations_per_ip: int = 10
    creations_global: int = 200
    creation_window_seconds: int = 3600
    retention_months: int = 12
    log_level: str = "INFO"
    api_docs: bool = True

    # Programme generator. The model is chosen here, on the server, never by the client.
    llm_provider: str = "fake"
    openrouter_api_key: str = field(default="", repr=False)
    openrouter_model: str = ""
    llm_timeout_seconds: float = 45.0
    # Hard stop for the whole application, on top of the limit set on the key itself.
    llm_daily_budget_usd: float = 0.50
    # Counted before each call, then replaced by the cost reported by the provider.
    llm_reserve_usd: float = 0.02

    # Place search. "off" removes every call to OpenStreetMap without a new release.
    geocoder: str = "off"
    geocoder_url: str = "https://nominatim.openstreetmap.org/search"
    geocoder_user_agent: str = "Runaway/0.4 (+https://github.com/oumar180/runaway)"
    place_searches_per_ip: int = 40

    @classmethod
    def from_env(cls) -> "Settings":
        provider = _choice("LLM_PROVIDER", "fake", ("fake", "openrouter"))
        key, model = os.environ.get("OPENROUTER_API_KEY", "").strip(), os.environ.get("OPENROUTER_MODEL", "").strip()
        if provider == "openrouter" and not (key and model):
            raise ValueError("LLM_PROVIDER=openrouter demande OPENROUTER_API_KEY et OPENROUTER_MODEL.")
        return cls(
            cors_origins=parse_origins(os.environ.get("CORS_ORIGINS", "")),
            creations_per_ip=_int("RATE_LIMIT_CREATIONS_PER_IP", cls.creations_per_ip),
            creations_global=_int("RATE_LIMIT_CREATIONS_GLOBAL", cls.creations_global),
            creation_window_seconds=_int("RATE_LIMIT_WINDOW_SECONDS", cls.creation_window_seconds),
            retention_months=_int("RETENTION_MONTHS", cls.retention_months),
            log_level=(os.environ.get("LOG_LEVEL") or cls.log_level).upper(),
            api_docs=_choice("API_DOCS", "on", ("on", "off")) == "on",
            llm_provider=provider, openrouter_api_key=key, openrouter_model=model,
            llm_timeout_seconds=_float("LLM_TIMEOUT_SECONDS", cls.llm_timeout_seconds, 1),
            llm_daily_budget_usd=_float("LLM_DAILY_BUDGET_USD", cls.llm_daily_budget_usd),
            llm_reserve_usd=_float("LLM_RESERVE_USD", cls.llm_reserve_usd),
            geocoder=_choice("GEOCODER", "nominatim", ("nominatim", "off")),
            geocoder_url=os.environ.get("GEOCODER_URL") or cls.geocoder_url,
            geocoder_user_agent=os.environ.get("GEOCODER_USER_AGENT") or cls.geocoder_user_agent,
            place_searches_per_ip=_int("RATE_LIMIT_PLACE_SEARCHES_PER_IP", cls.place_searches_per_ip),
        )
