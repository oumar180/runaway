"""Place search through OpenStreetMap (Nominatim), one request per second at most, cached for good.

Usage policy: https://operations.osmfoundation.org/policies/nominatim/
The search only starts when somebody asks for it: no completion while typing, no batch.
"""
import re
import threading
import time
from datetime import datetime, timezone

import httpx
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.models import PlaceSearch
from app.observability import log

SOURCE = "OpenStreetMap"


class GeocoderUnavailable(Exception):
    pass


def normalize(query: str) -> str:
    return re.sub(r"\s+", " ", query).strip().casefold()[:200]


class Nominatim:
    def __init__(self, sessions, url: str, user_agent: str, interval: float = 1.1, max_wait: float = 6.0,
                 transport=None, clock=time.monotonic, sleep=time.sleep):
        self.sessions, self.url, self.interval, self.max_wait = sessions, url, interval, max_wait
        self.clock, self.sleep = clock, sleep
        self._http = httpx.Client(timeout=8.0, transport=transport, headers={"User-Agent": user_agent})
        self._gate = threading.Lock()
        self._next = 0.0

    def close(self) -> None:
        self._http.close()

    def cached(self, query: str) -> PlaceSearch | None:
        with self.sessions() as session:
            return session.scalar(select(PlaceSearch).where(PlaceSearch.query == normalize(query)))

    def search(self, query: str) -> PlaceSearch:
        """The cache first. An empty answer is an answer: it is kept too."""
        known = self.cached(query)
        if known:
            return known
        results = self._fetch(query)
        found = PlaceSearch(query=normalize(query), source=SOURCE, fetched_at=datetime.now(timezone.utc),
                            results=results)
        try:
            with self.sessions.begin() as session:
                session.add(found)
        except IntegrityError:
            # Somebody searched the same thing at the same time.
            return self.cached(query) or found
        return found

    def _wait_turn(self) -> None:
        with self._gate:
            now = self.clock()
            wait = max(0.0, self._next - now)
            if wait > self.max_wait:
                raise GeocoderUnavailable
            self._next = now + wait + self.interval
        if wait:
            self.sleep(wait)

    def _fetch(self, query: str) -> list[dict]:
        self._wait_turn()
        try:
            response = self._http.get(self.url, params={"q": query, "format": "jsonv2", "limit": 5,
                                                        "accept-language": "fr"})
            response.raise_for_status()
            return [{"label": str(item["display_name"])[:300], "lat": round(float(item["lat"]), 6),
                     "lon": round(float(item["lon"]), 6), "kind": str(item.get("type", ""))[:40]}
                    for item in response.json()[:5]]
        except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
            log.warning("geocoder_failed")
            raise GeocoderUnavailable from None
