from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


def _now() -> datetime:
    return datetime.now(timezone.utc)


class Trip(Base):
    __tablename__ = "trips"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Refreshed at most once a day by reads; the retention purge relies on it.
    last_opened_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True, default=_now)
    read_token_hash: Mapped[str] = mapped_column(String(64))
    # NULL for trips created before editing existed: they stay read-only.
    edit_token_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    revision: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    is_example: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    preferences: Mapped[dict] = mapped_column(JSON)
    itinerary: Mapped[dict] = mapped_column(JSON)
    budget: Mapped[dict] = mapped_column(JSON)
    budget_inputs: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    generator: Mapped[str] = mapped_column(String(30))
    # Which model wrote the first draft, when a real one did.
    generator_model: Mapped[str | None] = mapped_column(String(100), nullable=True)


class TripVersion(Base):
    """One frozen copy of the trip per successful change."""

    __tablename__ = "trip_versions"
    __table_args__ = (UniqueConstraint("trip_id", "revision", name="uq_trip_versions_revision"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    trip_id: Mapped[str] = mapped_column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    kind: Mapped[str] = mapped_column(String(30))
    label: Mapped[str] = mapped_column(String(300))
    preferences: Mapped[dict] = mapped_column(JSON)
    itinerary: Mapped[dict] = mapped_column(JSON)
    budget_inputs: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class PlaceSearch(Base):
    """Answers of the geocoder, kept for good: a text is searched only once."""

    __tablename__ = "place_searches"

    query: Mapped[str] = mapped_column(String(200), primary_key=True)
    source: Mapped[str] = mapped_column(String(30))
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    results: Mapped[list] = mapped_column(JSON)


class LlmCall(Base):
    """What each call to a paid model cost. No trip, no text, no address."""

    __tablename__ = "llm_calls"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)
    model: Mapped[str] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(20))
    cost_usd: Mapped[float] = mapped_column(Float)
    tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
