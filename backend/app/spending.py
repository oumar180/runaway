"""Daily cost limit of the paid model, kept in the database so that a restart does not reset it."""
import threading
from datetime import datetime, timezone

from sqlalchemy import func, select, update

from app.llm import DailyBudgetReached
from app.models import LlmCall


class SpendingLedger:
    def __init__(self, sessions, daily_limit_usd: float, reserve_usd: float,
                 clock=lambda: datetime.now(timezone.utc)):
        self.sessions, self.limit, self.reserve, self.clock = sessions, daily_limit_usd, reserve_usd, clock
        # Two requests at the same second must not both take the last cents.
        self._lock = threading.Lock()

    def spent_today(self, session=None) -> float:
        midnight = self.clock().replace(hour=0, minute=0, second=0, microsecond=0)
        query = select(func.coalesce(func.sum(LlmCall.cost_usd), 0.0)).where(LlmCall.created_at >= midnight)
        if session is not None:
            return float(session.scalar(query))
        with self.sessions() as own:
            return float(own.scalar(query))

    def open(self, model: str) -> int:
        """Reserve a call before making it. Raises DailyBudgetReached without calling anything."""
        with self._lock, self.sessions.begin() as session:
            if self.spent_today(session) + self.reserve > self.limit:
                raise DailyBudgetReached
            call = LlmCall(model=model, status="pending", cost_usd=self.reserve, created_at=self.clock())
            session.add(call)
            session.flush()
            return call.id

    def close(self, call_id: int, status: str, cost: float | None, tokens: int | None, latency_ms: int) -> None:
        values = {"status": status, "tokens": tokens, "latency_ms": latency_ms}
        if isinstance(cost, (int, float)) and cost >= 0:
            values["cost_usd"] = float(cost)
        with self.sessions.begin() as session:
            session.execute(update(LlmCall).where(LlmCall.id == call_id).values(**values))


def report(sessions, days: int = 30) -> dict:
    """Measured cost of the calls: python -m app.spending"""
    from datetime import timedelta
    since = datetime.now(timezone.utc) - timedelta(days=days)
    with sessions() as session:
        rows = session.execute(
            select(LlmCall.model, LlmCall.status, func.count(), func.sum(LlmCall.cost_usd),
                   func.avg(LlmCall.latency_ms), func.avg(LlmCall.tokens))
            .where(LlmCall.created_at >= since).group_by(LlmCall.model, LlmCall.status)
            .order_by(LlmCall.model, LlmCall.status)).all()
    return {"days": days, "calls": [
        {"model": model, "status": status, "count": count, "cost_usd": round(float(cost or 0), 6),
         "average_latency_ms": round(float(latency)) if latency else None,
         "average_tokens": round(float(tokens)) if tokens else None}
        for model, status, count, cost, latency, tokens in rows]}


if __name__ == "__main__":
    import json

    from app.config import database_url
    from app.db import make_database

    engine, make_session = make_database(database_url())
    try:
        print(json.dumps(report(make_session), ensure_ascii=False, indent=2))
    finally:
        engine.dispose()
