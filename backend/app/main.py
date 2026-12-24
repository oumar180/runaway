import copy
import hashlib
import hmac
import secrets
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID

from fastapi import FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import delete, func, or_, select, text, update
from sqlalchemy.exc import SQLAlchemyError

from app import changes, examples
from app.budget import budget_from_lines, day_count, normalize_lines
from app.changes import Refused
from app.config import Settings, database_url
from app.db import make_database
from app.llm import DailyBudgetReached, FakeLLM, GeneratorUnavailable, LLMClient, OpenRouterClient, check_programme
from app.models import Trip, TripVersion
from app.observability import configure_logging, install_request_logging, log
from app.places import GeocoderUnavailable, Nominatim
from app.ratelimit import RateLimited, SlidingWindowLimiter
from app.schemas import (BudgetUpdate, DayUpdate, Expected, LockUpdate, Place, PlaceSearchRequest, PlaceUpdate,
                         StopCreate, StopMove, StopUpdate, TripRequest, TripUpdate)
from app.spending import SpendingLedger

# Older versions are dropped beyond this, so that a trip cannot grow without limit.
KEPT_VERSIONS = 60
Auth = Header(default=None)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _error(status: int, code: str, message: str) -> HTTPException:
    return HTTPException(status, {"code": code, "message": message})


def _bearer(authorization: str | None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Lien ou jeton de lecture requis.")
    return _hash(authorization[7:])


def _role(trip: Trip | None, token_hash: str) -> str:
    # Same 404 for unknown trip and wrong secret: the id alone reveals nothing.
    if trip is None:
        raise HTTPException(404, "Voyage introuvable.")
    if trip.edit_token_hash and hmac.compare_digest(trip.edit_token_hash, token_hash):
        return "organizer"
    if hmac.compare_digest(trip.read_token_hash, token_hash):
        return "reader"
    raise HTTPException(404, "Voyage introuvable.")


def _require_organizer(trip: Trip | None, token_hash: str, message: str) -> None:
    if _role(trip, token_hash) != "organizer":
        raise _error(403, "read_only", message)


def _lines(trip: Trip | TripVersion) -> list[dict] | None:
    return (trip.budget_inputs or {}).get("lines")


def _budget(lines: list[dict] | None, prefs: dict) -> dict:
    return budget_from_lines(lines, prefs["travelers"], prefs["budget_cents"], day_count(prefs))


def _snapshot(trip: Trip | TripVersion) -> dict:
    return {"preferences": trip.preferences, "itinerary": trip.itinerary, "lines": _lines(trip)}


def _serialize(trip: Trip, role: str, retention_months: int) -> dict:
    lines = _lines(trip)
    return {
        "id": trip.id, "created_at": trip.created_at, "updated_at": trip.updated_at,
        "revision": trip.revision, "role": role, "editable": trip.edit_token_hash is not None,
        "is_example": bool(trip.is_example), "preferences": trip.preferences,
        "itinerary": changes.dump(changes.load(trip.itinerary)),
        # Recomputed on every read so old trips get the same budget shape.
        "budget": _budget(lines, trip.preferences),
        "budget_lines": normalize_lines(lines),
        "generator": trip.generator, "generator_model": trip.generator_model,
        "last_opened_at": trip.last_opened_at, "retention_months": retention_months,
    }


def create_app(url: str | None = None, llm: LLMClient | None = None, settings: Settings | None = None,
               geocoder: Nominatim | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    configure_logging(settings.log_level)
    engine, sessions = make_database(url or database_url())
    outline = FakeLLM()
    if llm is None and settings.llm_provider == "openrouter":
        llm = OpenRouterClient(settings.openrouter_api_key, settings.openrouter_model,
                               SpendingLedger(sessions, settings.llm_daily_budget_usd, settings.llm_reserve_usd),
                               timeout=settings.llm_timeout_seconds)
    generator = llm or outline
    if geocoder is None and settings.geocoder == "nominatim":
        geocoder = Nominatim(sessions, settings.geocoder_url, settings.geocoder_user_agent)
    limiter = SlidingWindowLimiter(settings.creations_per_ip, settings.creations_global,
                                   settings.creation_window_seconds)
    search_limiter = SlidingWindowLimiter(settings.place_searches_per_ip, 10 * settings.place_searches_per_ip,
                                          settings.creation_window_seconds)

    @asynccontextmanager
    async def lifespan(app):
        yield
        for client in (llm, geocoder):
            if hasattr(client, "close"):
                client.close()
        engine.dispose()

    app = FastAPI(title="Runaway", version="0.4.0", lifespan=lifespan,
                  docs_url="/docs" if settings.api_docs else None, redoc_url=None,
                  openapi_url="/openapi.json" if settings.api_docs else None)
    app.state.engine = engine
    app.state.limiter = limiter
    app.state.settings = settings
    # Exact origins only (never "*"). No cookies: secrets travel in the Authorization header.
    app.add_middleware(
        CORSMiddleware, allow_origins=list(settings.cors_origins), allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID", "Retry-After"], max_age=600)
    # Added last, so it wraps CORS too: refused preflights are logged with their request id.
    install_request_logging(app)

    @app.exception_handler(Refused)
    async def refused(request: Request, error: Refused):
        return JSONResponse({"detail": {"code": error.code, "message": error.message}}, error.status)

    # ---------- Shared steps ----------

    def serialize(trip: Trip, role: str) -> dict:
        return _serialize(trip, role, settings.retention_months)

    def slot(which: SlidingWindowLimiter, request: Request, mine: str, everyone: str):
        # The client address is used here, in memory, and never written to the logs or the database.
        try:
            return which.acquire(request.client.host if request.client else "inconnu")
        except RateLimited as limit:
            log.warning("rate_limited", extra={"scope": limit.scope, "retry_after": limit.retry_after})
            minutes = max(1, round(limit.retry_after / 60))
            message = mine if limit.scope == "client" else everyone
            raise HTTPException(429, {"code": "rate_limited", "message": f"{message} Réessayez dans {minutes} min."},
                                headers={"Retry-After": str(limit.retry_after)}) from None

    def creation_slot(request: Request):
        return slot(limiter, request, "Trop de voyages créés depuis cette connexion.",
                    "Le service reçoit trop de créations en ce moment.")

    def version(trip: Trip, kind: str, label: str) -> TripVersion:
        return TripVersion(trip_id=trip.id, revision=trip.revision, kind=kind, label=label[:300],
                           preferences=trip.preferences, itinerary=trip.itinerary, budget_inputs=trip.budget_inputs)

    def store(trip: Trip, response: Response, label: str) -> dict:
        read_token, edit_token = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        trip.read_token_hash, trip.edit_token_hash = _hash(read_token), _hash(edit_token)
        trip.revision = 1
        try:
            with sessions.begin() as session:
                session.add(trip)
                session.flush()
                session.add(version(trip, "creation", label))
                trip_id = trip.id
        except SQLAlchemyError:
            raise HTTPException(503, "Sauvegarde indisponible. Vérifiez la base et ses migrations.") from None
        response.headers["Cache-Control"] = "no-store"
        return {"id": trip_id, "read_token": read_token, "edit_token": edit_token, "generator": trip.generator}

    def write(trip_id: UUID, authorization: str | None, expected: int, kind: str, mutate, response: Response) -> dict:
        """Every change goes through here: rights, revision, atomic write, then one more version."""
        token_hash = _bearer(authorization)
        try:
            with sessions.begin() as session:
                trip = session.get(Trip, str(trip_id))
                _require_organizer(trip, token_hash, "Ce lien donne un accès en lecture seule.")
                if trip.revision != expected:
                    raise _error(409, "revision_conflict",
                                 "Le voyage a changé depuis votre dernier chargement. Rechargez la dernière version.")
                before = version(trip, "depart", "Avant l’historique")
                values, label = mutate(session, trip)
                # Compare-and-swap: a concurrent writer that got there first makes this match nothing.
                result = session.execute(
                    update(Trip).where(Trip.id == trip.id, Trip.revision == expected)
                    .values(**values, revision=expected + 1, updated_at=datetime.now(timezone.utc))
                    .execution_options(synchronize_session=False))
                if result.rowcount != 1:
                    raise _error(409, "revision_conflict",
                                 "Le voyage a changé pendant l’enregistrement. Rechargez la dernière version.")
                keep_history(session, before, kind, label)
            with sessions() as session:
                fresh = serialize(session.get(Trip, str(trip_id)), "organizer")
        except SQLAlchemyError:
            raise HTTPException(503, "Sauvegarde indisponible.") from None
        response.headers["Cache-Control"] = "no-store"
        return fresh

    def keep_history(session, before: TripVersion, kind: str, label: str) -> None:
        of_trip = TripVersion.trip_id == before.trip_id
        if not session.scalar(select(func.count()).select_from(TripVersion).where(of_trip)):
            # A trip older than the history: its state before this first change is worth keeping.
            session.add(before)
            session.flush()
        trip = session.get(Trip, before.trip_id, populate_existing=True)
        session.add(version(trip, kind, label))
        session.execute(delete(TripVersion).where(of_trip, TripVersion.revision <= trip.revision - KEPT_VERSIONS)
                        .execution_options(synchronize_session=False))

    def on_itinerary(change):
        """Turn a function of app.changes into a mutation of the stored trip."""
        def mutate(session, trip):
            itinerary = changes.load(trip.itinerary)
            label = change(itinerary)
            return {"itinerary": changes.dump(itinerary)}, label
        return mutate

    def read(trip_id: UUID, authorization: str | None, build, organizer_only: str | None = None):
        token_hash = _bearer(authorization)
        try:
            with sessions() as session:
                trip = session.get(Trip, str(trip_id))
                role = _role(trip, token_hash)
                if organizer_only and role != "organizer":
                    raise _error(403, "read_only", organizer_only)
                return build(session, trip, role)
        except SQLAlchemyError:
            raise HTTPException(503, "Lecture indisponible.") from None

    # ---------- Service ----------

    @app.get("/health")
    def health():
        return {"status": "ok", "generator": generator.name}

    @app.get("/ready")
    def ready():
        try:
            with engine.connect() as connection:
                connection.execute(text("SELECT id, revision, last_opened_at, generator_model FROM trips LIMIT 1"))
                connection.execute(text("SELECT id FROM trip_versions LIMIT 1"))
        except SQLAlchemyError:
            raise HTTPException(503, "Base indisponible ou migrations manquantes.") from None
        return {"status": "ready"}

    @app.get("/config")
    def config():
        """What the interface must say truthfully: is the programme written by a model, can places be searched."""
        return {"generator": generator.name, "simulated": generator is outline or generator.name == "fake",
                "model": getattr(generator, "model", None), "place_search": geocoder is not None,
                "retention_months": settings.retention_months}

    # ---------- Creation ----------

    @app.post("/trips", status_code=201)
    def create_trip(request: TripRequest, response: Response, http: Request, outline_only: bool = Query(default=False)):
        # Invalid bodies are refused (422) before this point and do not use the quota.
        # outline_only is an explicit choice of the user when the model fails: never a silent replacement.
        chosen = outline if outline_only else generator
        release = creation_slot(http)
        try:
            itinerary = write_programme(chosen, request)
            prefs = request.model_dump(mode="json")
            trip = Trip(preferences=prefs, itinerary=changes.with_ids(itinerary.model_dump(mode="json")),
                        budget=_budget(None, prefs), generator=chosen.name,
                        generator_model=getattr(chosen, "model", None))
            return store(trip, response, "Carnet créé")
        except Exception:
            # Nothing was stored: the attempt does not count, unless it may have cost money.
            if not getattr(chosen, "paid", False):
                release()
            raise

    def write_programme(chosen: LLMClient, request: TripRequest):
        try:
            return check_programme(chosen.generate(request), request)
        except TimeoutError:
            raise _error(504, "generator_timeout", "Le générateur n’a pas répondu à temps.") from None
        except DailyBudgetReached:
            log.warning("llm_daily_budget_reached")
            raise _error(503, "generator_quota", "La limite du jour pour les programmes automatiques est atteinte.") from None
        except GeneratorUnavailable as error:
            raise _error(503, error.code, error.message) from None
        except ValueError:
            raise _error(502, "generator_invalid", "Le générateur a renvoyé un programme inutilisable.") from None

    @app.post("/trips/example", status_code=201)
    def create_example(response: Response, http: Request):
        release = creation_slot(http)
        try:
            prefs = TripRequest.model_validate(examples.PREFERENCES).model_dump(mode="json")
            trip = Trip(is_example=True, preferences=prefs,
                        itinerary=changes.with_ids(copy.deepcopy(examples.ITINERARY)),
                        budget_inputs={"lines": copy.deepcopy(examples.BUDGET_LINES)},
                        budget=_budget(examples.BUDGET_LINES, prefs), generator="exemple")
            return store(trip, response, "Copie de l’exemple")
        except Exception:
            release()
            raise

    # ---------- Reading and deleting ----------

    @app.get("/trips/{trip_id}")
    def read_trip(trip_id: UUID, response: Response, authorization: str | None = Auth):
        result = read(trip_id, authorization, lambda session, trip, role: serialize(trip, role))
        touch_opened(str(trip_id))
        response.headers["Cache-Control"] = "no-store"
        return result

    def touch_opened(trip_id: str) -> None:
        # At most one write a day per trip; never changes the revision.
        now = datetime.now(timezone.utc)
        try:
            with sessions.begin() as session:
                session.execute(
                    update(Trip).where(Trip.id == trip_id, or_(Trip.last_opened_at.is_(None),
                                                               Trip.last_opened_at < now - timedelta(days=1)))
                    .values(last_opened_at=now).execution_options(synchronize_session=False))
        except SQLAlchemyError:
            # Reading must not fail because the retention date could not be refreshed.
            log.warning("last_opened_not_updated")

    @app.delete("/trips/{trip_id}", status_code=204)
    def delete_trip(trip_id: UUID, authorization: str | None = Auth):
        token_hash = _bearer(authorization)
        try:
            with sessions.begin() as session:
                trip = session.get(Trip, str(trip_id))
                _require_organizer(trip, token_hash, "Seul l’organisateur peut supprimer ce voyage.")
                session.execute(delete(TripVersion).where(TripVersion.trip_id == trip.id))
                session.delete(trip)
        except SQLAlchemyError:
            raise HTTPException(503, "Suppression indisponible. Rien n’a été effacé.") from None
        log.info("trip_deleted")
        return Response(status_code=204, headers={"Cache-Control": "no-store"})

    @app.post("/trips/{trip_id}/keys/{kind}")
    def renew_key(trip_id: UUID, kind: Literal["read", "edit"], response: Response,
                  authorization: str | None = Auth):
        """Replace a secret: the previous link or key stops working at once, for everybody."""
        token_hash, token = _bearer(authorization), secrets.token_urlsafe(32)
        try:
            with sessions.begin() as session:
                trip = session.get(Trip, str(trip_id))
                _require_organizer(trip, token_hash, "Seul l’organisateur peut renouveler une clé.")
                setattr(trip, f"{kind}_token_hash", _hash(token))
        except SQLAlchemyError:
            raise HTTPException(503, "Sauvegarde indisponible. La clé n’a pas changé.") from None
        log.info("key_renewed", extra={"kind": kind})
        response.headers["Cache-Control"] = "no-store"
        return {"token": token}

    # ---------- Programme ----------

    @app.patch("/trips/{trip_id}/days/{day}")
    def rename_day(trip_id: UUID, day: int, body: DayUpdate, response: Response, authorization: str | None = Auth):
        def change(itinerary):
            found = changes.find_day(itinerary, day)
            if found.title == body.title:
                raise Refused(422, "no_change", "Aucune modification à appliquer.")
            found.title = body.title
            return f"J{day} renommée « {body.title} »"
        return write(trip_id, authorization, body.expected_revision, "jour", on_itinerary(change), response)

    @app.post("/trips/{trip_id}/days/{day}/stops", status_code=201)
    def add_stop(trip_id: UUID, day: int, body: StopCreate, response: Response, authorization: str | None = Auth):
        return write(trip_id, authorization, body.expected_revision, "ajout",
                     on_itinerary(lambda itinerary: changes.add_stop(itinerary, day, body)), response)

    @app.patch("/trips/{trip_id}/days/{day}/stops/{index}")
    def edit_stop(trip_id: UUID, day: int, index: int, body: StopUpdate, response: Response,
                  authorization: str | None = Auth):
        return write(trip_id, authorization, body.expected_revision, "activite",
                     on_itinerary(lambda itinerary: changes.edit_stop(itinerary, day, index, body)), response)

    @app.delete("/trips/{trip_id}/days/{day}/stops/{index}")
    def remove_stop(trip_id: UUID, day: int, index: int, response: Response, expected_revision: int = Query(ge=1),
                    authorization: str | None = Auth):
        return write(trip_id, authorization, expected_revision, "retrait",
                     on_itinerary(lambda itinerary: changes.remove_stop(itinerary, day, index)), response)

    @app.post("/trips/{trip_id}/days/{day}/stops/{index}/move")
    def move_stop(trip_id: UUID, day: int, index: int, body: StopMove, response: Response,
                  authorization: str | None = Auth):
        return write(trip_id, authorization, body.expected_revision, "deplacement",
                     on_itinerary(lambda itinerary: changes.move_stop(itinerary, day, index, body.day, body.index)),
                     response)

    @app.put("/trips/{trip_id}/days/{day}/stops/{index}/lock")
    def lock_stop(trip_id: UUID, day: int, index: int, body: LockUpdate, response: Response,
                  authorization: str | None = Auth):
        def change(itinerary):
            stop = changes.find_stop(itinerary, day, index)
            stop.locked = body.locked
            return f"On garde « {stop.name} » (J{day})" if body.locked else f"« {stop.name} » déverrouillée (J{day})"
        return write(trip_id, authorization, body.expected_revision, "verrou", on_itinerary(change), response)

    # ---------- Places ----------

    @app.post("/trips/{trip_id}/places/search")
    def search_places(trip_id: UUID, body: PlaceSearchRequest, http: Request, authorization: str | None = Auth):
        read(trip_id, authorization, lambda *_: None, "Seul l’organisateur peut situer une activité.")
        if geocoder is None:
            raise _error(503, "places_off", "La recherche de lieux est désactivée sur ce serveur.")
        try:
            found = geocoder.cached(body.query)
            if found is None:
                slot(search_limiter, http, "Trop de recherches de lieux depuis cette connexion.",
                     "Le service reçoit trop de recherches de lieux.")
                found = geocoder.search(body.query)
        except (GeocoderUnavailable, SQLAlchemyError):
            raise _error(503, "places_unavailable", "La recherche de lieux ne répond pas. L’activité reste non située : "
                                                    "réessayez plus tard.") from None
        return {"query": body.query, "source": found.source, "results": found.results}

    @app.put("/trips/{trip_id}/days/{day}/stops/{index}/place")
    def place_stop(trip_id: UUID, day: int, index: int, body: PlaceUpdate, response: Response,
                   authorization: str | None = Auth):
        def change(itinerary):
            stop = changes.find_stop(itinerary, day, index)
            if body.confirmed is not None:
                if stop.place is None:
                    raise Refused(409, "not_located", "Situez d’abord cette activité.")
                stop.place.state = "confirmed" if body.confirmed else "located"
                return f"Position de « {stop.name} » {'confirmée' if body.confirmed else 'à confirmer'} (J{day})"
            # Only a position the server itself found: the client sends a text and a rank, never coordinates.
            found = geocoder.cached(body.query) if geocoder else None
            if found is None or body.choice >= len(found.results):
                raise Refused(409, "search_again", "Relancez la recherche avant de choisir une position.")
            result = found.results[body.choice]
            stop.place = Place(state="located", lat=result["lat"], lon=result["lon"], label=result["label"],
                               source=found.source, fetched_at=found.fetched_at.date())
            return f"« {stop.name} » située sur la carte (J{day})"
        return write(trip_id, authorization, body.expected_revision, "lieu", on_itinerary(change), response)

    @app.delete("/trips/{trip_id}/days/{day}/stops/{index}/place")
    def forget_place(trip_id: UUID, day: int, index: int, response: Response, expected_revision: int = Query(ge=1),
                     authorization: str | None = Auth):
        def change(itinerary):
            stop = changes.find_stop(itinerary, day, index)
            if stop.place is None:
                raise Refused(422, "no_change", "Cette activité n’est pas située.")
            stop.place = None
            return f"Position de « {stop.name} » retirée (J{day})"
        return write(trip_id, authorization, expected_revision, "lieu", on_itinerary(change), response)

    # ---------- Budget and brief ----------

    @app.put("/trips/{trip_id}/budget")
    def save_budget(trip_id: UUID, body: BudgetUpdate, response: Response, authorization: str | None = Auth):
        def mutate(session, trip):
            lines = [line.model_dump() for line in body.lines]
            return {"budget_inputs": {"lines": lines}, "budget": _budget(lines, trip.preferences)}, "Budget modifié"
        return write(trip_id, authorization, body.expected_revision, "budget", mutate, response)

    @app.post("/trips/{trip_id}/preview")
    def preview_trip_change(trip_id: UUID, body: TripUpdate, authorization: str | None = Auth):
        """« Ça implique » : the consequences of a new brief, computed for real and written nowhere."""
        def build(session, trip, role):
            after = body.preferences()
            result = changes.change_trip(trip.preferences, trip.itinerary, _lines(trip), after)
            return {"revision": trip.revision, "changed": result["changed"],
                    "preferences": {"before": trip.preferences, "after": after},
                    "added_days": result["added_days"], "removed_days": result["removed_days"],
                    "blocking": result["blocking"], "to_review": result["to_review"],
                    "budget": {"before": _budget(_lines(trip), trip.preferences),
                               "after": _budget(result["lines"], after)}}
        return read(trip_id, authorization, build, "Ce lien donne un accès en lecture seule.")

    @app.put("/trips/{trip_id}/preferences")
    def change_trip(trip_id: UUID, body: TripUpdate, response: Response, authorization: str | None = Auth):
        def mutate(session, trip):
            before, after = trip.preferences, body.preferences()
            result = changes.change_trip(before, trip.itinerary, _lines(trip), after)
            if result["blocking"]:
                names = ", ".join(f"« {item['name']} » (J{item['day']})" for item in result["blocking"])
                raise Refused(409, "locked", f"Ce changement supprimerait ce que vous gardez : {names}. "
                                             "Déplacez ou déverrouillez d’abord.")
            values = {"preferences": after, "itinerary": changes.dump(result["itinerary"]),
                      "budget": _budget(result["lines"], after)}
            if result["lines"]:
                values["budget_inputs"] = {"lines": result["lines"]}
            return values, changes.change_label(before, after, result["changed"])
        return write(trip_id, authorization, body.expected_revision, "voyage", mutate, response)

    # ---------- History ----------

    def find_version(session, trip: Trip, revision: int) -> TripVersion:
        found = session.scalar(select(TripVersion).where(TripVersion.trip_id == trip.id,
                                                         TripVersion.revision == revision))
        if found is None:
            raise Refused(404, "version_not_found", "Cette version n’est plus dans l’historique.")
        return found

    @app.get("/trips/{trip_id}/versions")
    def list_versions(trip_id: UUID, response: Response, authorization: str | None = Auth):
        def build(session, trip, role):
            rows = session.execute(
                select(TripVersion.revision, TripVersion.created_at, TripVersion.kind, TripVersion.label)
                .where(TripVersion.trip_id == trip.id).order_by(TripVersion.revision.desc())).all()
            return {"current": trip.revision, "kept": KEPT_VERSIONS, "versions": [row._asdict() for row in rows]}
        response.headers["Cache-Control"] = "no-store"
        return read(trip_id, authorization, build)

    @app.get("/trips/{trip_id}/versions/{revision}")
    def compare_version(trip_id: UUID, revision: int, response: Response, authorization: str | None = Auth):
        """What going back to this version would change, before doing it."""
        def build(session, trip, role):
            found = find_version(session, trip, revision)
            return {"revision": found.revision, "created_at": found.created_at, "label": found.label,
                    "changes": changes.compare(_snapshot(trip), _snapshot(found)),
                    "budget": {"before": _budget(_lines(trip), trip.preferences),
                               "after": _budget(_lines(found), found.preferences)}}
        response.headers["Cache-Control"] = "no-store"
        return read(trip_id, authorization, build)

    @app.post("/trips/{trip_id}/versions/{revision}/restore")
    def restore_version(trip_id: UUID, revision: int, body: Expected, response: Response,
                        authorization: str | None = Auth):
        def mutate(session, trip):
            found = find_version(session, trip, revision)
            if _snapshot(found) == _snapshot(trip):
                raise Refused(422, "no_change", "Le voyage est déjà dans cet état.")
            # A step forward with an old content: the revision never goes back.
            return ({"preferences": found.preferences, "itinerary": found.itinerary,
                     "budget_inputs": found.budget_inputs, "budget": _budget(_lines(found), found.preferences)},
                    f"Retour à la version {revision}")
        return write(trip_id, authorization, body.expected_revision, "retour", mutate, response)

    return app


app = create_app()
