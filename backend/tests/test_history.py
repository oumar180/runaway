import pytest
from sqlalchemy import func, select

from app import main
from app.models import TripVersion
from conftest import auth
from test_editing import budget_lines
from test_trip_changes import Organizer


@pytest.fixture
def me(client, payload):
    return Organizer(client, client.post("/trips", json=payload).json())


def versions(me, token=None):
    return me.client.get(f"{me.path}/versions", headers=auth(token) if token else me.headers).json()


def test_every_change_leaves_a_version(me):
    me.call("patch", "/days/1/stops/0", {"name": "Bus de nuit"})
    me.call("put", "/days/1/stops/0/lock", {"locked": True})
    me.call("put", "/budget", {"lines": budget_lines(repas={"central": 100})})
    history = versions(me, me.trip["read_token"])
    assert history["current"] == 4
    assert [(v["revision"], v["kind"]) for v in history["versions"]] == [
        (4, "budget"), (3, "verrou"), (2, "activite"), (1, "creation")]
    assert history["versions"][2]["label"] == "« Bus de nuit » modifiée (J1)"


def test_a_refused_change_leaves_no_version(me):
    me.call("patch", "/days/1/stops/0", {}, 422)
    me.client.patch(f"{me.path}/days/1/stops/0", headers=me.headers, json={"expected_revision": 9, "name": "x"})
    assert len(versions(me)["versions"]) == 1


def test_comparison_says_what_going_back_changes(me):
    first = me.data
    me.call("patch", "/days/1/stops/0", {"name": "Bus de nuit"})
    me.call("delete", "/days/2/stops/0")
    me.call("post", "/days/2/stops", {"name": "Marché", "city": "Caen"}, 201)
    me.call("put", "/budget", {"lines": budget_lines(repas={"central": 100})})
    me.call("put", "/preferences", me.brief(travelers=5))
    found = me.client.get(f"{me.path}/versions/1", headers=me.headers).json()
    difference = found["changes"]
    assert difference["preferences"] == [{"field": "travelers", "before": 5, "after": 3}]
    assert [s["name"] for s in difference["stops_back"]] == [first["itinerary"]["days"][1]["stops"][0]["name"]]
    assert [s["name"] for s in difference["stops_lost"]] == ["Marché"]
    assert [(s["name"], s["current_name"]) for s in difference["stops_changed"]] == [("Trajet depuis Paris", "Bus de nuit")]
    assert difference["budget_posts"] == ["Repas"]
    assert me.client.get(f"{me.path}/versions/99", headers=me.headers).status_code == 404


def test_going_back_moves_the_revision_forward_and_can_be_undone(me):
    first = me.data
    me.call("patch", "/days/1/stops/0", {"name": "Bus de nuit"})
    me.call("put", "/preferences", me.brief(end_date="2027-06-16", travelers=2))
    changed = me.data
    me.call("post", "/versions/1/restore")
    assert me.data["revision"] == 4
    assert (me.data["itinerary"], me.data["preferences"]) == (first["itinerary"], first["preferences"])
    assert me.data["budget"]["travelers"] == 3
    assert versions(me)["versions"][0]["label"] == "Retour à la version 1"
    me.call("post", "/versions/3/restore")
    assert me.data["revision"] == 5 and me.data["itinerary"] == changed["itinerary"]
    assert me.call("post", "/versions/3/restore", expect=422)["detail"]["code"] == "no_change"


def test_restore_respects_the_revision(me):
    me.call("patch", "/days/1/stops/0", {"name": "Bus de nuit"})
    stale = me.client.post(f"{me.path}/versions/1/restore", headers=me.headers, json={"expected_revision": 1})
    assert stale.status_code == 409 and stale.json()["detail"]["code"] == "revision_conflict"


def test_history_is_bounded(me, monkeypatch):
    monkeypatch.setattr(main, "KEPT_VERSIONS", 5)
    for number in range(8):
        me.call("patch", "/days/1/stops/0", {"name": f"Idée {number}"})
    assert [v["revision"] for v in versions(me)["versions"]] == [9, 8, 7, 6, 5]
    with me.client.app.state.engine.connect() as connection:
        assert connection.execute(select(func.count()).select_from(TripVersion)
                                  .where(TripVersion.trip_id == me.trip["id"])).scalar_one() == 5


def test_one_trip_never_shows_the_versions_of_another(client, payload, me):
    other = client.post("/trips", json=payload).json()
    assert client.get(f"{me.path}/versions", headers=auth(other["edit_token"])).status_code == 404
    assert client.get(f"{me.path}/versions").status_code == 401
