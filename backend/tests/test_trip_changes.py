"""Adding, moving, removing activities, and changing the brief with its consequences."""
import pytest

from conftest import auth
from test_editing import budget_lines


@pytest.fixture
def trip(client, payload):
    return client.post("/trips", json=payload).json()


class Organizer:
    """Follows the revision, like the interface does."""

    def __init__(self, client, trip):
        self.client, self.trip, self.path = client, trip, f"/trips/{trip['id']}"
        self.headers, self.data = auth(trip["edit_token"]), None
        self.data = client.get(self.path, headers=self.headers).json()

    def call(self, method, path, body=None, expect=200):
        body = {"expected_revision": self.data["revision"], **(body or {})}
        if method == "delete":
            response = self.client.delete(self.path + path, headers=self.headers, params=body)
        else:
            response = getattr(self.client, method)(self.path + path, headers=self.headers, json=body)
        assert response.status_code == expect, response.text
        if response.status_code < 300 and "revision" in response.json() and method != "preview":
            if "itinerary" in response.json():
                self.data = response.json()
        return response.json()

    def names(self, day):
        return [stop["name"] for stop in self.data["itinerary"]["days"][day - 1]["stops"]]

    def brief(self, **changes):
        return {**self.data["preferences"], **changes}


@pytest.fixture
def me(client, trip):
    return Organizer(client, trip)


def test_outline_is_generic_and_marks_nothing_as_verified(me):
    days = me.data["itinerary"]["days"]
    assert [day["number"] for day in days] == [1, 2, 3]
    assert me.names(1)[0] == "Trajet depuis Paris" and me.names(3)[-1] == "Retour vers Paris"
    stops = [stop for day in days for stop in day["stops"]]
    assert all(stop["place"] is None and not stop["locked"] for stop in stops)
    assert len({stop["id"] for stop in stops}) == len(stops)


def test_added_stop_goes_to_its_moment_and_is_to_review(me):
    me.call("post", "/days/1/stops", {"name": "Glace au port", "city": "Honfleur", "moment": "apres_midi"}, 201)
    assert me.names(1) == ["Trajet depuis Paris", "S’installer et repérer les alentours", "Glace au port", "Dîner ensemble"]
    added = me.data["itinerary"]["days"][0]["stops"][2]
    assert added["needs_review"] is True and added["category"] == "activite"


def test_a_day_has_a_maximum(me):
    for number in range(7):
        me.call("post", "/days/1/stops", {"name": f"Idée {number}", "city": "Honfleur"}, 201)
    refused = me.call("post", "/days/1/stops", {"name": "De trop", "city": "Honfleur"}, 409)
    assert refused["detail"]["code"] == "day_full"


def test_move_within_a_day_takes_the_moment_of_its_new_place(me):
    me.call("post", "/days/1/stops/2/move", {"day": 1, "index": 0})
    assert me.names(1)[0] == "Dîner ensemble"
    assert me.data["itinerary"]["days"][0]["stops"][0]["moment"] == "matin"
    assert me.call("post", "/days/1/stops/0/move", {"day": 1, "index": 0}, 422)["detail"]["code"] == "no_change"


def test_move_to_another_day_and_remove(me):
    me.call("post", "/days/1/stops/2/move", {"day": 3, "index": 9})
    assert me.names(1) == ["Trajet depuis Paris", "S’installer et repérer les alentours"]
    assert me.names(3)[-1] == "Dîner ensemble"
    for _ in range(2):
        me.call("delete", "/days/1/stops/0")
    assert me.names(1) == []
    me.call("delete", "/days/1/stops/0", expect=404)


def test_a_kept_decision_cannot_be_moved_or_removed(me):
    me.call("put", "/days/1/stops/0/lock", {"locked": True})
    for call in [("post", "/days/1/stops/0/move", {"day": 2, "index": 0}), ("delete", "/days/1/stops/0")]:
        assert me.call(*call, expect=409)["detail"]["code"] == "locked"
    assert me.names(1)[0] == "Trajet depuis Paris"


def test_travel_and_moment_can_be_set_and_erased(me):
    me.call("patch", "/days/2/stops/1", {"travel": {"mode": "velo", "minutes": 25, "confirmed": True}})
    stop = me.data["itinerary"]["days"][1]["stops"][1]
    assert stop["travel"] == {"mode": "velo", "minutes": 25, "confirmed": True} and stop["needs_review"] is False
    me.call("patch", "/days/2/stops/1", {"travel": None, "moment": None})
    stop = me.data["itinerary"]["days"][1]["stops"][1]
    assert stop["travel"] is None and stop["moment"] is None
    me.call("patch", "/days/2/stops/1", {"travel": {"mode": "velo", "confirmed": True}}, 422)


def test_day_title(me):
    me.call("patch", "/days/2", {"title": "Falaises"})
    assert me.data["itinerary"]["days"][1]["title"] == "Falaises"
    me.call("patch", "/days/2", {"title": "Falaises"}, 422)
    me.call("patch", "/days/9", {"title": "Rien"}, 404)


def test_a_reader_can_change_nothing(client, trip):
    path, headers = f"/trips/{trip['id']}", auth(trip["read_token"])
    brief = client.get(path, headers=headers).json()["preferences"]
    body = {"expected_revision": 1}
    calls = [
        client.post(f"{path}/days/1/stops", headers=headers, json={**body, "name": "x", "city": "y"}),
        client.delete(f"{path}/days/1/stops/0", headers=headers, params=body),
        client.post(f"{path}/days/1/stops/0/move", headers=headers, json={**body, "day": 2, "index": 0}),
        client.patch(f"{path}/days/1", headers=headers, json={**body, "title": "x"}),
        client.put(f"{path}/preferences", headers=headers, json={**body, **brief, "travelers": 5}),
        client.post(f"{path}/preview", headers=headers, json={**body, **brief, "travelers": 5}),
        client.post(f"{path}/places/search", headers=headers, json={"query": "Honfleur"}),
        client.put(f"{path}/days/1/stops/0/place", headers=headers, json={**body, "confirmed": True}),
        client.delete(f"{path}/days/1/stops/0/place", headers=headers, params=body),
        client.post(f"{path}/versions/1/restore", headers=headers, json=body),
        client.post(f"{path}/keys/read", headers=headers), client.post(f"{path}/keys/edit", headers=headers),
    ]
    assert [call.status_code for call in calls] == [403] * len(calls)
    assert client.get(path, headers=headers).json()["revision"] == 1


# ---------- One more night, the test case of the product file ----------

def test_one_more_night_shows_its_consequences_before_applying(me):
    # Free lodging for the stay, meals per day, a transport price and nothing else known.
    me.call("put", "/budget", {"lines": budget_lines(
        transport={"low": 4000, "central": 5000, "high": 6000},
        hebergement={"low": 0, "central": 0, "high": 0, "shared": True},
        repas={"low": 1000, "central": 1500, "high": 2000, "unit": "day"},
        activites={"low": 0, "central": 1000, "high": 2000}, annexes={"low": 0, "central": 0, "high": 1000})})
    assert me.data["budget"]["scenarios"]["central"]["within_budget"] is True
    me.call("put", "/days/3/stops/2/lock", {"locked": True})

    revision = me.data["revision"]
    preview = me.call("post", "/preview", me.brief(end_date="2027-06-15"))
    assert preview["changed"] == ["end_date"] and preview["added_days"] == [4] and preview["blocking"] == []
    # Free for three days does not mean free for four: the group has to say so again.
    assert preview["to_review"] == ["Hébergement", "Activités", "Frais annexes"]
    before, after = (preview["budget"][side]["scenarios"]["central"] for side in ("before", "after"))
    assert after["known_total_cents"] - before["known_total_cents"] == 1620
    assert after["within_budget"] is None and after["complete"] is True
    assert me.client.get(me.path, headers=me.headers).json()["revision"] == revision

    me.call("put", "/preferences", me.brief(end_date="2027-06-15"))
    assert me.data["itinerary"]["days"][3] == {"number": 4, "title": "Journée à imaginer", "stops": []}
    assert me.data["itinerary"]["days"][2]["stops"][2]["locked"] is True
    assert me.data["budget"]["scenarios"] == preview["budget"]["after"]["scenarios"]
    assert [line["needs_review"] for line in me.data["budget_lines"]] == [False, True, False, True, True]
    # Saving the amounts again, looked at, allows a conclusion.
    lines = [{k: v for k, v in line.items() if k != "label"} | {"needs_review": False}
             for line in me.data["budget_lines"]]
    me.call("put", "/budget", {"lines": lines})
    assert me.data["budget"]["scenarios"]["central"]["within_budget"] is True


def test_shortening_never_deletes_a_kept_decision(me):
    me.call("put", "/days/3/stops/0/lock", {"locked": True})
    shorter = me.brief(end_date="2027-06-13")
    preview = me.call("post", "/preview", shorter)
    assert preview["removed_days"][0]["number"] == 3 and preview["blocking"][0]["day"] == 3
    refused = me.call("put", "/preferences", shorter, 409)
    assert refused["detail"]["code"] == "locked" and "J3" in refused["detail"]["message"]
    me.call("put", "/days/3/stops/0/lock", {"locked": False})
    me.call("put", "/preferences", shorter)
    assert len(me.data["itinerary"]["days"]) == 2


def test_more_travelers_share_the_common_costs(me):
    me.call("put", "/budget", {"lines": budget_lines(
        transport={"central": 5000}, hebergement={"central": 30000, "shared": True})})
    preview = me.call("post", "/preview", me.brief(travelers=4))
    assert preview["to_review"] == ["Hébergement"]
    central = {side: preview["budget"][side]["scenarios"]["central"]["posts"][1]["cents"] for side in ("before", "after")}
    assert central == {"before": 10000, "after": 7500}


@pytest.mark.parametrize("patch", [{"end_date": "2027-06-30"}, {"travelers": 9}, {"departure": "lyon"},
                                   {"budget_cents": 0}, {"destination": " "}, {"inconnu": 1}])
def test_a_changed_brief_keeps_the_same_limits(me, patch):
    me.call("put", "/preferences", me.brief(**patch), 422)
    me.call("post", "/preview", me.brief(**patch), 422)


def test_identical_brief_is_refused(me):
    assert me.call("put", "/preferences", me.brief(), 422)["detail"]["code"] == "no_change"


# ---------- Secrets ----------

def test_renewed_keys_cut_the_previous_ones(client, trip):
    path, edit = f"/trips/{trip['id']}", auth(trip["edit_token"])
    read = client.post(f"{path}/keys/read", headers=edit)
    assert read.headers["cache-control"] == "no-store"
    assert client.get(path, headers=auth(trip["read_token"])).status_code == 404
    assert client.get(path, headers=auth(read.json()["token"])).json()["role"] == "reader"
    new = client.post(f"{path}/keys/edit", headers=edit).json()["token"]
    assert client.get(path, headers=edit).status_code == 404
    assert client.get(path, headers=auth(new)).json()["role"] == "organizer"
    assert client.post(f"{path}/keys/admin", headers=auth(new)).status_code == 422
