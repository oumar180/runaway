from dataclasses import dataclass
from datetime import date
from decimal import Decimal, ROUND_HALF_UP

BUDGET_POSTS = {
    "transport": "Transport",
    "hebergement": "Hébergement",
    "repas": "Repas",
    "activites": "Activités",
    "annexes": "Frais annexes",
}
UNITS = ("stay", "night", "day")
SCENARIOS = ("low", "central", "high")
MARGIN = Decimal("1.08")


@dataclass(frozen=True)
class CostItem:
    """Amounts in cents: for the group or per traveler, for the stay, per night or per day."""

    name: str
    low: int | None
    central: int | None
    high: int | None
    shared: bool = False
    unit: str = "stay"
    # The trip changed since this amount was typed: it still counts, but nobody confirmed it.
    needs_review: bool = False

    def __post_init__(self):
        values = (self.low, self.central, self.high)
        if any(v is not None and (type(v) is not int or v < 0) for v in values):
            raise ValueError("Les coûts sont des centimes entiers positifs ou inconnus.")
        known = [v for v in values if v is not None]
        if known != sorted(known):
            raise ValueError("Les scénarios doivent être ordonnés.")
        if self.unit not in UNITS:
            raise ValueError("Unité de coût inconnue.")


def _round(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def calculate_budget(items: list[CostItem], travelers: int, ceiling_cents: int, days: int = 1) -> dict:
    """The only place of the project where an amount is computed. Every figure shown comes from here."""
    if type(travelers) is not int or travelers < 1:
        raise ValueError("Au moins un voyageur est requis.")
    if type(ceiling_cents) is not int or ceiling_cents < 0:
        raise ValueError("Plafond invalide.")
    if type(days) is not int or days < 1:
        raise ValueError("Au moins une journée est requise.")
    times = {"stay": 1, "night": days - 1, "day": days}
    to_review = [item.name for item in items if item.needs_review]
    scenarios = {}
    for scenario in SCENARIOS:
        subtotal = Decimal(0)
        missing, posts = [], []
        for item in items:
            amount = getattr(item, scenario)
            if amount is None:
                missing.append(item.name)
                posts.append({"label": item.name, "cents": None, "group_cents": None})
                continue
            each = Decimal(amount) * times[item.unit]
            if item.shared:
                each /= travelers
            subtotal += each
            posts.append({"label": item.name, "cents": _round(each), "group_cents": _round(each * travelers)})
        # Margin applied once, rounding only at the very end of each figure.
        total, group_total = _round(subtotal * MARGIN), _round(subtotal * travelers * MARGIN)
        complete = bool(items) and not missing
        scenarios[scenario] = {
            "known_total_cents": total,
            "group_known_total_cents": group_total,
            "margin_cents": total - _round(subtotal),
            "group_margin_cents": group_total - _round(subtotal * travelers),
            # What is left under the ceiling once the known posts are paid. Negative when it is exceeded.
            "remaining_cents": ceiling_cents - total,
            "group_remaining_cents": ceiling_cents * travelers - group_total,
            "ceiling_ratio": round(total / ceiling_cents, 4) if ceiling_cents else None,
            "complete": complete,
            "missing_items": missing,
            "to_review_items": to_review,
            "posts": posts,
            # Already over with the known posts only: the missing ones cannot bring it back under.
            "exceeded": total > ceiling_cents and not to_review,
            # No verdict while a post is unknown, nor on an amount typed for another version of the trip.
            "within_budget": total <= ceiling_cents if complete and not to_review else None,
        }
    return {"currency": "EUR", "margin_percent": 8, "per_person": True, "travelers": travelers,
            "days": days, "nights": days - 1,
            "ceiling_cents": ceiling_cents, "group_ceiling_cents": ceiling_cents * travelers,
            "scenarios": scenarios}


def normalize_lines(lines: list[dict] | None) -> list[dict]:
    """The five posts, always, in the same order. Lines saved before units existed are for the whole stay."""
    by_key = {line["key"]: line for line in lines or []}
    return [{"key": key, "label": label,
             **{scenario: by_key.get(key, {}).get(scenario) for scenario in SCENARIOS},
             "shared": bool(by_key.get(key, {}).get("shared", False)),
             "unit": by_key.get(key, {}).get("unit") or "stay",
             "needs_review": bool(by_key.get(key, {}).get("needs_review", False))}
            for key, label in BUDGET_POSTS.items()]


def budget_from_lines(lines: list[dict] | None, travelers: int, ceiling_cents: int, days: int = 1) -> dict:
    items = [CostItem(line["label"], line["low"], line["central"], line["high"], line["shared"],
                      line["unit"], line["needs_review"])
             for line in normalize_lines(lines)]
    return calculate_budget(items, travelers, ceiling_cents, days)


def unknown_budget(travelers: int, ceiling_cents: int, days: int = 1) -> dict:
    # No historical AI-generated prices are silently imported as real estimates.
    return budget_from_lines(None, travelers, ceiling_cents, days)


def lines_after_trip_change(lines: list[dict] | None, before: dict, after: dict) -> list[dict] | None:
    """Flag the amounts that a change of dates, group or destination makes doubtful.

    An amount per night or per day follows a new duration by itself. An amount typed for the whole
    stay does not: nobody knows yet what one more night costs, so it has to be looked at again.
    """
    if not lines:
        return lines
    longer_or_shorter = day_count(before) != day_count(after)
    moved = before["start_date"] != after["start_date"]
    elsewhere = any(before[key] != after[key] for key in ("destination", "departure"))
    group = before["travelers"] != after["travelers"]
    result = []
    for line in normalize_lines(lines):
        known = any(line[scenario] is not None for scenario in SCENARIOS)
        doubtful = (elsewhere
                    or (longer_or_shorter and line["unit"] == "stay" and line["key"] != "transport")
                    or (group and line["shared"])
                    or (moved and line["key"] in ("transport", "hebergement")))
        result.append({**line, "needs_review": line["needs_review"] or (known and doubtful)})
    return result


def day_count(preferences: dict) -> int:
    start, end = (date.fromisoformat(str(preferences[key])) for key in ("start_date", "end_date"))
    return (end - start).days + 1
