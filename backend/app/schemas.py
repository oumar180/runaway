from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Category = Literal["visite", "activite", "temps_libre", "repas", "trajet"]
Moment = Literal["matin", "midi", "apres_midi", "soir"]
BudgetKey = Literal["transport", "hebergement", "repas", "activites", "annexes"]
BudgetUnit = Literal["stay", "night", "day"]
TravelMode = Literal["a_pied", "velo", "transports", "train", "voiture", "autre"]
MAX_STOPS = 10


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class TripRequest(StrictModel):
    departure: Literal["paris", "toulouse"]
    destination: str = Field(min_length=2, max_length=100)
    start_date: date
    end_date: date
    travelers: int = Field(ge=1, le=8, strict=True)
    budget_cents: int = Field(ge=100, le=1_000_000, strict=True)
    style: Literal["nature", "culture", "plage", "equilibre"] = "equilibre"

    @model_validator(mode="after")
    def valid_dates(self):
        if not 0 <= (self.end_date - self.start_date).days <= 13:
            raise ValueError("Le voyage doit durer entre 1 et 14 jours, dates incluses.")
        return self

    @property
    def day_count(self) -> int:
        return (self.end_date - self.start_date).days + 1


class Stop(StrictModel):
    name: str = Field(min_length=1, max_length=150)
    city: str = Field(min_length=1, max_length=100)
    description: str = Field(min_length=1, max_length=500)
    category: Category
    # A moment of the day, never an invented hour.
    moment: Moment | None = None
    # A model cannot assert verification or supply invented coordinates.


class Day(StrictModel):
    number: int = Field(ge=1, le=14, strict=True)
    title: str = Field(min_length=1, max_length=150)
    stops: list[Stop] = Field(min_length=1, max_length=6)


class Itinerary(StrictModel):
    title: str = Field(min_length=1, max_length=150)
    days: list[Day] = Field(min_length=1, max_length=14)


class Place(StrictModel):
    """A position, always with its source, its date and what we know of it."""

    state: Literal["located", "confirmed"] = "located"
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    label: str = Field(min_length=1, max_length=300)
    source: str = Field(min_length=1, max_length=60)
    fetched_at: date


class Travel(StrictModel):
    """How to reach this stop from the previous one. A duration counts only once somebody checked it."""

    mode: TravelMode
    minutes: int | None = Field(default=None, ge=1, le=2880, strict=True)
    confirmed: bool = False

    @model_validator(mode="after")
    def confirmed_needs_duration(self):
        if self.confirmed and self.minutes is None:
            raise ValueError("Un trajet confirmé a besoin d’une durée.")
        return self


class StoredStop(Stop):
    # Stable name for the interface; writes are addressed by day, index and revision.
    id: str = Field(default="", max_length=20)
    locked: bool = False
    needs_review: bool = False
    # No place means "supposed": a name that nobody located.
    place: Place | None = None
    travel: Travel | None = None


class StoredDay(StrictModel):
    number: int = Field(ge=1, le=14, strict=True)
    title: str = Field(min_length=1, max_length=150)
    # A day may be empty: the group has not decided anything yet.
    stops: list[StoredStop] = Field(default_factory=list, max_length=MAX_STOPS)


class StoredItinerary(StrictModel):
    title: str = Field(min_length=1, max_length=150)
    days: list[StoredDay] = Field(min_length=1, max_length=14)


class Expected(StrictModel):
    expected_revision: int = Field(ge=1, strict=True)


class StopUpdate(Expected):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    city: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, min_length=1, max_length=500)
    category: Category | None = None
    # Sent as null, these two are erased. Not sent, they are left alone.
    moment: Moment | None = None
    travel: Travel | None = None
    review_done: bool = False


class StopCreate(Expected):
    name: str = Field(min_length=1, max_length=150)
    city: str = Field(min_length=1, max_length=100)
    description: str = Field(default="À préciser.", min_length=1, max_length=500)
    category: Category = "activite"
    moment: Moment | None = None
    travel: Travel | None = None


class StopMove(Expected):
    day: int = Field(ge=1, le=14, strict=True)
    index: int = Field(ge=0, le=MAX_STOPS, strict=True)


class DayUpdate(Expected):
    title: str = Field(min_length=1, max_length=150)


class TripUpdate(TripRequest):
    """The whole brief again, so that the limits are the same as on creation."""

    expected_revision: int = Field(ge=1, strict=True)

    def preferences(self) -> dict:
        return self.model_dump(mode="json", exclude={"expected_revision"})


class PlaceSearchRequest(StrictModel):
    query: str = Field(min_length=3, max_length=200)


class PlaceUpdate(Expected):
    """Either pick an answer of the last search, or say whether the position is right."""

    query: str | None = Field(default=None, min_length=3, max_length=200)
    choice: int | None = Field(default=None, ge=0, le=9, strict=True)
    confirmed: bool | None = None

    @model_validator(mode="after")
    def one_intention(self):
        picking = self.query is not None and self.choice is not None
        if picking == (self.confirmed is not None) or (self.query is None) != (self.choice is None):
            raise ValueError("Choisissez un résultat de recherche, ou confirmez la position.")
        return self


class LockUpdate(Expected):
    locked: bool


Cents = int | None


class BudgetLine(StrictModel):
    key: BudgetKey
    low: Cents = Field(default=None, ge=0, le=10_000_000, strict=True)
    central: Cents = Field(default=None, ge=0, le=10_000_000, strict=True)
    high: Cents = Field(default=None, ge=0, le=10_000_000, strict=True)
    shared: bool = False
    unit: BudgetUnit = "stay"
    # Kept true by the interface as long as nobody looked at the amount again.
    needs_review: bool = False

    @model_validator(mode="after")
    def ordered(self):
        known = [v for v in (self.low, self.central, self.high) if v is not None]
        if known != sorted(known):
            raise ValueError("Les montants doivent respecter bas ≤ central ≤ haut.")
        return self


class BudgetUpdate(Expected):
    lines: list[BudgetLine] = Field(min_length=1, max_length=5)

    @model_validator(mode="after")
    def unique_keys(self):
        keys = [line.key for line in self.lines]
        if len(keys) != len(set(keys)):
            raise ValueError("Chaque poste ne peut apparaître qu’une fois.")
        return self
