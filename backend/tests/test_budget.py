import pytest
from app.budget import CostItem, calculate_budget


def test_common_and_individual_costs_and_single_margin():
    result = calculate_budget([CostItem("Chambre", 6000, 9000, 12000, True),
                               CostItem("Billet", 2000, 3000, 4000)], 3, 7000)
    assert result["scenarios"]["central"]["known_total_cents"] == 6480
    assert result["scenarios"]["central"]["within_budget"] is True
    assert result["scenarios"]["high"]["within_budget"] is False


def test_unknown_cost_never_means_affordable():
    result = calculate_budget([CostItem("Retour", None, None, None)], 3, 45000)
    for value in result["scenarios"].values():
        assert value["complete"] is False
        assert value["within_budget"] is None
        assert value["missing_items"] == ["Retour"]


def test_round_only_after_sum():
    items = [CostItem(str(i), 100, 100, 100, True) for i in range(3)]
    assert calculate_budget(items, 3, 1000)["scenarios"]["central"]["known_total_cents"] == 108


def test_group_total_rounds_once_from_unrounded_subtotal():
    result = calculate_budget([CostItem("Gîte", 10000, 10000, 10000, True)], 3, 5000)
    central = result["scenarios"]["central"]
    assert central["known_total_cents"] == 3600
    assert central["group_known_total_cents"] == 10800
    assert result["group_ceiling_cents"] == 15000


def test_explicit_zero_is_known_but_none_is_missing():
    result = calculate_budget([CostItem("Activités", 0, 0, 0), CostItem("Repas", None, 100, 100)], 1, 1000)
    assert result["scenarios"]["central"]["complete"] is True
    assert result["scenarios"]["low"]["missing_items"] == ["Repas"]


def test_empty_catalog_is_not_complete():
    assert calculate_budget([], 3, 45000)["scenarios"]["central"]["within_budget"] is None


@pytest.mark.parametrize("values", [(200, 100, 300), (-1, 100, 200), (1.5, 100, 200)])
def test_bad_estimates_rejected(values):
    with pytest.raises(ValueError): CostItem("test", *values)


def test_units_follow_the_duration():
    items = [CostItem("Gîte", 6000, 6000, 6000, True, "night"), CostItem("Repas", 1000, 1000, 1000, False, "day")]
    three, four = (calculate_budget(items, 2, 50000, days)["scenarios"]["central"] for days in (3, 4))
    # 3 days are 2 nights: 6000 × 2 / 2 + 1000 × 3 = 9000, then the margin.
    assert three["known_total_cents"] == 9720
    # One more night and one more day: 9000 + 4000.
    assert four["known_total_cents"] == 14040
    assert [post["cents"] for post in three["posts"]] == [6000, 3000]
    assert three["margin_cents"] == 720 and three["remaining_cents"] == 40280


def test_a_day_trip_has_no_night():
    result = calculate_budget([CostItem("Gîte", 5000, 5000, 5000, True, "night")], 2, 1000, 1)
    assert result["nights"] == 0 and result["scenarios"]["central"]["known_total_cents"] == 0


def test_no_verdict_on_an_amount_to_review():
    doubtful = calculate_budget([CostItem("Gîte", 100, 100, 100, needs_review=True)], 1, 1000)["scenarios"]["central"]
    assert doubtful["complete"] is True and doubtful["within_budget"] is None
    assert doubtful["to_review_items"] == ["Gîte"] and doubtful["exceeded"] is False


def test_already_exceeded_even_with_a_missing_post():
    items = [CostItem("Train", 2000, 2000, 2000), CostItem("Repas", None, None, None)]
    central = calculate_budget(items, 1, 1000)["scenarios"]["central"]
    assert central["exceeded"] is True and central["within_budget"] is None
    assert central["remaining_cents"] == 1000 - 2160
