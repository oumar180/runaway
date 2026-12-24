"""Retention: a trip nobody has opened for N months can be purged.

In production, compose.prod.yaml runs it once a day. By hand, from the backend folder:

    python -m app.retention              # dry run: counts, deletes nothing
    python -m app.retention --apply      # deletes for real
    python -m app.retention --months 6   # other retention than RETENTION_MONTHS
    python -m app.retention --apply --every-hours 24   # keeps running
"""
import argparse
import calendar
import json
import time
from datetime import datetime, timezone

from sqlalchemy import delete, func, select
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError

from app.config import Settings, database_url
from app.db import make_database
from app.models import Trip, TripVersion


def months_before(moment: datetime, months: int) -> datetime:
    """Same day and time `months` calendar months earlier, clamped to the month's last day."""
    years, month_index = divmod(moment.month - 1 - months, 12)
    year, month = moment.year + years, month_index + 1
    day = min(moment.day, calendar.monthrange(year, month)[1])
    return moment.replace(year=year, month=month, day=day)


def purge_inactive_trips(engine: Engine, months: int, now: datetime | None = None, apply: bool = False) -> dict:
    """Delete (or with apply=False only count) trips last opened before the cutoff.

    A trip without a last opening date is kept: when in doubt, nothing is deleted.
    """
    if months < 1:
        raise ValueError("La durée de conservation doit être d’au moins un mois.")
    cutoff = months_before(now or datetime.now(timezone.utc), months)
    stale = Trip.last_opened_at.is_not(None) & (Trip.last_opened_at < cutoff)
    with engine.begin() as connection:
        if apply:
            # Explicit: SQLite does not follow the foreign key.
            connection.execute(delete(TripVersion).where(TripVersion.trip_id.in_(select(Trip.id).where(stale))))
            count = connection.execute(delete(Trip).where(stale)).rowcount
        else:
            count = connection.execute(select(func.count()).select_from(Trip).where(stale)).scalar_one()
    return {"cutoff": cutoff.isoformat(), "months": months, "applied": apply, "trips": count}


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Purge des voyages non ouverts depuis N mois.")
    parser.add_argument("--months", type=int, default=Settings.from_env().retention_months)
    parser.add_argument("--apply", action="store_true", help="supprimer réellement (sinon : simple comptage)")
    parser.add_argument("--every-hours", type=float, help="recommencer à cet intervalle, sans s’arrêter")
    args = parser.parse_args(argv)
    engine, _ = make_database(database_url())
    try:
        while True:
            try:
                result = purge_inactive_trips(engine, args.months, apply=args.apply)
                print(json.dumps(result, ensure_ascii=False), flush=True)
            except SQLAlchemyError:
                if not args.every_hours:
                    raise
                print(json.dumps({"error": "base indisponible, nouvel essai plus tard"}, ensure_ascii=False), flush=True)
            if not args.every_hours:
                break
            time.sleep(args.every_hours * 3600)
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
