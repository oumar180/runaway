import logging

import httpx
import pytest
from sqlalchemy import delete

from app.config import Settings
from app.db import make_database
from app.models import PlaceSearch
from app.places import GeocoderUnavailable, Nominatim
from test_trip_changes import Organizer

HONFLEUR = {"display_name": "Honfleur, Calvados, Normandie, France", "lat": "49.4188", "lon": "0.2333", "type": "town"}


class FakeOsm:
    def __init__(self):
        self.asked, self.status, self.answer = [], 200, [HONFLEUR]

    def __call__(self, request):
        self.asked.append(request)
        return httpx.Response(self.status, json=self.answer)


@pytest.fixture
def osm():
    return FakeOsm()


@pytest.fixture
def geocoder(database_url, osm):
    engine, sessions = make_database(database_url)
    with engine.begin() as connection:
        connection.execute(delete(PlaceSearch))
    made = Nominatim(sessions, "https://osm.example/search", "Runaway/test", transport=httpx.MockTransport(osm),
                     sleep=lambda seconds: None)
    yield made
    made.close()
    engine.dispose()


@pytest.fixture
def me(make_client, geocoder, payload):
    client = make_client(Settings(creations_per_ip=10_000, creations_global=10_000, place_searches_per_ip=3),
                         geocoder=geocoder)
    return Organizer(client, client.post("/trips", json=payload).json())


def search(me, query):
    return me.client.post(f"{me.path}/places/search", headers=me.headers, json={"query": query})


def test_a_text_is_searched_only_once(me, osm):
    first = search(me, "Vieux bassin, Honfleur").json()
    assert first["results"][0] == {"label": HONFLEUR["display_name"], "lat": 49.4188, "lon": 0.2333, "kind": "town"}
    assert search(me, "  vieux BASSIN,   honfleur ").json()["results"] == first["results"]
    assert len(osm.asked) == 1
    assert osm.asked[0].headers["user-agent"] == "Runaway/test"
    assert first["source"] == "OpenStreetMap"


def test_an_empty_answer_is_kept_too(me, osm):
    osm.answer = []
    assert search(me, "Lieu inventé").json()["results"] == []
    assert search(me, "Lieu inventé").json()["results"] == [] and len(osm.asked) == 1


def test_a_failure_is_not_kept_and_leaves_the_stop_supposed(me, osm):
    osm.status = 500
    failed = search(me, "Honfleur")
    assert failed.status_code == 503 and failed.json()["detail"]["code"] == "places_unavailable"
    osm.status = 200
    assert search(me, "Honfleur").status_code == 200


def test_locate_confirm_then_rename_goes_back_to_supposed(me):
    search(me, "Honfleur")
    me.call("put", "/days/1/stops/1/place", {"query": "Honfleur", "choice": 0})
    place = me.data["itinerary"]["days"][0]["stops"][1]["place"]
    assert place["state"] == "located" and (place["lat"], place["source"]) == (49.4188, "OpenStreetMap")
    me.call("put", "/days/1/stops/1/place", {"confirmed": True})
    assert me.data["itinerary"]["days"][0]["stops"][1]["place"]["state"] == "confirmed"
    me.call("patch", "/days/1/stops/1", {"description": "Même endroit"})
    assert me.data["itinerary"]["days"][0]["stops"][1]["place"]["state"] == "confirmed"
    me.call("patch", "/days/1/stops/1", {"name": "Ailleurs"})
    assert me.data["itinerary"]["days"][0]["stops"][1]["place"] is None


def test_position_can_be_removed(me):
    search(me, "Honfleur")
    me.call("put", "/days/1/stops/1/place", {"query": "Honfleur", "choice": 0})
    me.call("delete", "/days/1/stops/1/place")
    assert me.data["itinerary"]["days"][0]["stops"][1]["place"] is None
    me.call("delete", "/days/1/stops/1/place", expect=422)


def test_the_client_cannot_invent_a_position(me):
    search(me, "Honfleur")
    path = "/days/1/stops/1/place"
    me.call("put", path, {"lat": 1.0, "lon": 1.0}, 422)
    me.call("put", path, {"query": "Honfleur", "choice": 0, "confirmed": True}, 422)
    me.call("put", path, {"query": "Honfleur"}, 422)
    assert me.call("put", path, {"query": "Jamais cherché", "choice": 0}, 409)["detail"]["code"] == "search_again"
    assert me.call("put", path, {"query": "Honfleur", "choice": 5}, 409)["detail"]["code"] == "search_again"
    assert me.call("put", path, {"confirmed": True}, 409)["detail"]["code"] == "not_located"


def test_searches_are_limited_but_not_the_cache(me):
    assert [search(me, f"Lieu {n}").status_code for n in range(4)] == [200, 200, 200, 429]
    assert search(me, "Lieu 0").status_code == 200


def test_one_request_per_second_for_everybody(geocoder):
    waits, now = [], [100.0]
    geocoder.clock, geocoder.sleep = lambda: now[0], waits.append
    for number in range(3):
        geocoder.search(f"Endroit {number}")
    assert waits == pytest.approx([1.1, 2.2])
    geocoder._next = now[0] + 60
    with pytest.raises(GeocoderUnavailable):
        geocoder.search("Encore un")


def test_searched_texts_never_reach_the_logs(me):
    # httpx writes full addresses at INFO level, with the text of the search.
    for name in ("httpx", "httpcore"):
        assert not logging.getLogger(name).isEnabledFor(logging.INFO)


def test_the_search_can_be_switched_off(client, payload):
    me = Organizer(client, client.post("/trips", json=payload).json())
    assert client.get("/config").json()["place_search"] is False
    off = search(me, "Honfleur")
    assert off.status_code == 503 and off.json()["detail"]["code"] == "places_off"
