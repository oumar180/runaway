"""Pure functions on a stored trip: add, move, change the dates, compare two versions.

No database and no HTTP here. A refusal is a Refused, with the code the interface knows.
"""
import secrets

from app.budget import BUDGET_POSTS, SCENARIOS, day_count, lines_after_trip_change, normalize_lines
from app.schemas import MAX_STOPS, StoredDay, StoredItinerary, StoredStop

EMPTY_DAY = "Journée à imaginer"
FIELD_LABELS = {"departure": "Ville de départ", "destination": "Destination", "start_date": "Départ",
                "end_date": "Retour", "travelers": "Voyageurs", "budget_cents": "Plafond par personne",
                "style": "Ambiance"}


class Refused(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def new_id() -> str:
    return secrets.token_hex(4)


def load(data: dict) -> StoredItinerary:
    """Read a stored programme. Stops saved before ids existed get one from their position."""
    itinerary = StoredItinerary.model_validate(data)
    for day in itinerary.days:
        for index, stop in enumerate(day.stops):
            stop.id = stop.id or f"j{day.number}-{index}"
    return itinerary


def dump(itinerary: StoredItinerary) -> dict:
    return itinerary.model_dump(mode="json")


def with_ids(data: dict) -> dict:
    itinerary = StoredItinerary.model_validate(data)
    for day in itinerary.days:
        for stop in day.stops:
            stop.id = new_id()
    return dump(itinerary)


def find_day(itinerary: StoredItinerary, number: int) -> StoredDay:
    day = next((d for d in itinerary.days if d.number == number), None)
    if day is None:
        raise Refused(404, "stop_not_found", "Cette journée n’existe pas dans le programme.")
    return day


def find_stop(itinerary: StoredItinerary, number: int, index: int) -> StoredStop:
    day = find_day(itinerary, number)
    if not 0 <= index < len(day.stops):
        raise Refused(404, "stop_not_found", "Activité introuvable dans ce programme.")
    return day.stops[index]


def refuse_if_locked(stop: StoredStop, action: str) -> None:
    if stop.locked:
        raise Refused(409, "locked", f"Cette activité est verrouillée. Déverrouillez-la avant de la {action}.")


def refuse_if_full(day: StoredDay) -> None:
    if len(day.stops) >= MAX_STOPS:
        raise Refused(409, "day_full", f"Une journée contient au maximum {MAX_STOPS} activités.")


def edit_stop(itinerary: StoredItinerary, number: int, index: int, body) -> str:
    stop = find_stop(itinerary, number, index)
    changes = {field: getattr(body, field) for field in ("name", "city", "description", "category")
               if getattr(body, field) is not None and getattr(body, field) != getattr(stop, field)}
    # For these two, an explicit null erases the value.
    changes |= {field: getattr(body, field) for field in ("moment", "travel")
                if field in body.model_fields_set and getattr(body, field) != getattr(stop, field)}
    if changes:
        refuse_if_locked(stop, "modifier")
    if not changes and not body.review_done:
        raise Refused(422, "no_change", "Aucune modification à appliquer.")
    if "name" in changes or "city" in changes:
        # The position belonged to the previous place.
        stop.place = None
    for field, value in changes.items():
        setattr(stop, field, value)
    # A new way to get there is an answer, not a new doubt. Anything else is.
    doubtful = bool(changes.keys() - {"travel", "moment"})
    stop.needs_review = doubtful or (stop.needs_review and not body.review_done)
    return f"« {stop.name} » modifiée (J{number})" if changes else f"« {stop.name} » revue (J{number})"


def add_stop(itinerary: StoredItinerary, number: int, body) -> str:
    day = find_day(itinerary, number)
    refuse_if_full(day)
    fields = body.model_dump(exclude={"expected_revision"})
    day.stops.append(StoredStop(id=new_id(), needs_review=True, **fields))
    sort_by_moment(day)
    return f"« {body.name} » ajoutée (J{number})"


def remove_stop(itinerary: StoredItinerary, number: int, index: int) -> str:
    stop = find_stop(itinerary, number, index)
    refuse_if_locked(stop, "retirer")
    find_day(itinerary, number).stops.pop(index)
    return f"« {stop.name} » retirée (J{number})"


def move_stop(itinerary: StoredItinerary, number: int, index: int, to_day: int, to_index: int) -> str:
    stop, source, target = find_stop(itinerary, number, index), find_day(itinerary, number), find_day(itinerary, to_day)
    refuse_if_locked(stop, "déplacer")
    if source is not target:
        refuse_if_full(target)
    elif index == min(to_index, len(target.stops) - 1):
        raise Refused(422, "no_change", "L’activité est déjà à cette place.")
    source.stops.pop(index)
    to_index = min(to_index, len(target.stops))
    target.stops.insert(to_index, stop)
    around = [s.moment for s in (target.stops[max(0, to_index - 1):to_index] + target.stops[to_index + 1:to_index + 2])]
    if stop.moment and stop.moment not in around and any(around):
        # Dropped between two activities of another moment: it takes theirs.
        stop.moment = next(m for m in around if m)
        sort_by_moment(target)
    stop.travel = None
    stop.needs_review = True
    return f"« {stop.name} » déplacée (J{number} vers J{to_day})" if source is not target \
        else f"« {stop.name} » déplacée dans la journée (J{number})"


_ORDER = {"matin": 0, "midi": 1, "apres_midi": 2, "soir": 3}


def sort_by_moment(day: StoredDay) -> None:
    """Morning to evening. Stops without a moment stay last, and ties keep their order."""
    day.stops.sort(key=lambda stop: _ORDER.get(stop.moment, 4))


def resize(itinerary: StoredItinerary, days: int) -> tuple[list[int], list[StoredDay]]:
    """Add empty days at the end, or cut the last ones. Returns what was added and removed."""
    added = list(range(len(itinerary.days) + 1, days + 1))
    itinerary.days += [StoredDay(number=n, title=EMPTY_DAY) for n in added]
    removed = itinerary.days[days:]
    itinerary.days = itinerary.days[:days]
    return added, removed


def change_trip(before: dict, itinerary_data: dict, lines: list[dict] | None, after: dict) -> dict:
    """What a new brief does to the whole trip. Used as is by the preview and by the real change."""
    changed = [key for key in FIELD_LABELS if before[key] != after[key]]
    if not changed:
        raise Refused(422, "no_change", "Aucune modification à appliquer.")
    itinerary = load(itinerary_data)
    added, removed = resize(itinerary, day_count(after))
    new_lines = lines_after_trip_change(lines, before, after)
    old_flags = {line["key"]: line["needs_review"] for line in normalize_lines(lines)}
    return {
        "changed": changed,
        "itinerary": itinerary,
        "lines": new_lines,
        "added_days": added,
        "removed_days": [{"number": day.number, "title": day.title,
                          "stops": [{"name": s.name, "locked": s.locked} for s in day.stops]} for day in removed],
        # A kept decision never disappears because of a change of dates.
        "blocking": [{"day": day.number, "name": s.name} for day in removed for s in day.stops if s.locked],
        "to_review": [line["label"] for line in normalize_lines(new_lines)
                      if line["needs_review"] and not old_flags[line["key"]]],
    }


def change_label(before: dict, after: dict, changed: list[str]) -> str:
    days = (day_count(before), day_count(after))
    if days[0] != days[1]:
        return f"Durée du voyage : de {days[0]} à {days[1]} jour{'s' * (days[1] > 1)}"
    return "Voyage modifié : " + ", ".join(FIELD_LABELS[key].lower() for key in changed)


def compare(current: dict, target: dict) -> dict:
    """What going from the current trip to the target changes, in plain lists.

    Both are {"preferences", "itinerary", "lines"}. Stops are matched by id, so a renamed
    activity is a change and not a removal followed by an addition.
    """
    here, there = ({s.id: (d.number, s) for d in load(t["itinerary"]).days for s in d.stops}
                   for t in (current, target))

    def entry(day, stop):
        return {"day": day, "name": stop.name, "locked": stop.locked}

    def content(day, stop):
        return day, stop.model_dump(exclude={"needs_review"})

    lines_here, lines_there = (normalize_lines(t["lines"]) for t in (current, target))
    keys = (*SCENARIOS, "shared", "unit")
    return {
        "preferences": [{"field": key, "before": current["preferences"][key], "after": target["preferences"][key]}
                        for key in FIELD_LABELS if current["preferences"][key] != target["preferences"][key]],
        "stops_back": [entry(*there[i]) for i in there if i not in here],
        "stops_lost": [entry(*here[i]) for i in here if i not in there],
        "stops_changed": [{**entry(*there[i]), "current_name": here[i][1].name, "current_day": here[i][0]}
                          for i in there if i in here and content(*here[i]) != content(*there[i])],
        "budget_posts": [BUDGET_POSTS[a["key"]] for a, b in zip(lines_here, lines_there)
                         if any(a[k] != b[k] for k in keys)],
    }
