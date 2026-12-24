"""The fast calculation must agree with a slow one that is easy to read."""

import math
import random

import numpy as np
import polars as pl
import pytest

from fraud_model.features import (
    CATEGORIES,
    DAY_MS,
    EARTH_RADIUS_KM,
    FEATURES,
    HISTORY,
    HOUR_MS,
    build_features,
    to_payments,
)

START = 1_704_067_200_000  # Monday 1 January 2024, 00:00 UTC


def payment(number: int, card: str = "a", at: int = START, **changes: object) -> dict[str, object]:
    return {
        "payment_id": f"p{number:05}",
        "card_id": card,
        "paid_at_ms": at,
        "amount_paise": 1000,
        "category": "travel",
        "home_lat": 17.4,
        "home_long": 78.5,
        "merchant_lat": 17.5,
        "merchant_long": 78.4,
        "is_fraud": False,
    } | changes


def features(rows: list[dict[str, object]]) -> list[dict[str, float]]:
    table = build_features(to_payments(pl.DataFrame(rows)))
    return [dict(zip(FEATURES, row, strict=True)) for row in table.tolist()]


def slow_features(now: dict, past: list[dict]) -> dict[str, float]:  # type: ignore[type-arg]
    def km(a: tuple[float, float], b: tuple[float, float]) -> float:
        (lat1, long1), (lat2, long2) = a, b
        h = (
            math.sin(math.radians(lat2 - lat1) / 2) ** 2
            + math.cos(math.radians(lat1))
            * math.cos(math.radians(lat2))
            * math.sin(math.radians(long2 - long1) / 2) ** 2
        )
        return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(h))

    past = past[-HISTORY:]
    at, amount = now["paid_at_ms"], now["amount_paise"]
    shop = (now["merchant_lat"], now["merchant_long"])
    day = [p for p in past if p["paid_at_ms"] >= at - DAY_MS]
    same = [p["amount_paise"] for p in past if p["category"] == now["category"]]
    mean = sum(p["amount_paise"] for p in past) / len(past) if past else -1
    return {
        "amount_paise": amount,
        "category": CATEGORIES.index(now["category"]),
        "hour_utc": at // HOUR_MS % 24,
        "weekday": (at // DAY_MS + 3) % 7,
        "home_distance_km": km((now["home_lat"], now["home_long"]), shop),
        "seconds_since_last": (at - past[-1]["paid_at_ms"]) // 1000 if past else -1,
        "last_distance_km": (km((past[-1]["merchant_lat"], past[-1]["merchant_long"]), shop) if past else -1),
        "payments_1h": sum(p["paid_at_ms"] >= at - HOUR_MS for p in past),
        "payments_24h": len(day),
        "spent_24h_paise": sum(p["amount_paise"] for p in day),
        "mean_amount_paise": mean,
        "amount_to_mean": amount / mean if past else -1,
        "category_payments": len(same),
        "category_mean_paise": sum(same) / len(same) if same else -1,
    }


def test_agrees_with_the_slow_calculation_on_random_payments() -> None:
    chance = random.Random(7)  # noqa: S311
    rows = [
        payment(
            number,
            card=chance.choice("abc"),
            at=START + chance.randrange(20 * DAY_MS) // 1000 * 1000,
            amount_paise=chance.randrange(100, 90_000),
            category=chance.choice(CATEGORIES),
            merchant_lat=17.4 + chance.uniform(-1, 1),
            merchant_long=78.5 + chance.uniform(-1, 1),
        )
        for number in range(600)
    ]
    ordered = sorted(rows, key=lambda r: (r["card_id"], r["paid_at_ms"], r["payment_id"]))
    for index, (now, fast) in enumerate(zip(ordered, features(rows), strict=True)):
        past = [p for p in ordered[:index] if p["card_id"] == now["card_id"]]
        assert fast == pytest.approx(slow_features(now, past), rel=1e-9, abs=1e-6), now


def test_first_payment_has_no_history() -> None:
    [first] = features([payment(1)])
    assert first["seconds_since_last"] == first["mean_amount_paise"] == -1
    assert first["payments_24h"] == first["category_payments"] == 0


def test_a_later_payment_never_changes_an_earlier_one() -> None:
    before = [payment(1), payment(2, at=START + HOUR_MS)]
    later = payment(3, at=START + 2 * HOUR_MS, amount_paise=9_000_000)
    assert features([*before, later])[:2] == features(before)


def test_labels_are_not_used() -> None:
    rows = [payment(1), payment(2, at=START + 1000)]
    marked = [{**row, "is_fraud": True} for row in rows]
    assert features(rows) == features(marked)


def test_the_window_includes_exactly_one_hour() -> None:
    at_limit = features([payment(1), payment(2, at=START + HOUR_MS)])[1]
    too_old = features([payment(1), payment(2, at=START + HOUR_MS + 1000)])[1]
    assert (at_limit["payments_1h"], too_old["payments_1h"]) == (1, 0)


def test_only_the_last_50_payments_count() -> None:
    rows = [payment(n, at=START + n * 1000, amount_paise=n * 100) for n in range(1, 61)]
    last = features(rows)[-1]
    assert last["payments_1h"] == HISTORY
    assert last["mean_amount_paise"] == np.mean([n * 100 for n in range(10, 60)])


def test_an_unknown_category_stops_the_work() -> None:
    with pytest.raises(ValueError, match="casino"):
        features([payment(1, category="casino")])
