"""What the models see: this payment, and the card's last 50 payments before it.

Everything here can be worked out again from one short list per card. The live service keeps the same list in
Redis, so the offline and the live values can be compared one by one.

Rules for every value:
- Only earlier payments of the same card count. "Earlier" means a smaller (paid_at_ms, payment_id).
- Fraud labels are never used, because a payment company learns them days or weeks later.
- A value that needs history is -1 when the card has none.
"""

from dataclasses import dataclass

import numpy as np
import polars as pl
from numpy.typing import NDArray

from fraud_model.schema import CATEGORIES, FEATURES, HISTORY, Floats, Ints, Mask

HOUR_MS = 3_600_000
DAY_MS = 24 * HOUR_MS
EARTH_RADIUS_KM = 6371.0


@dataclass(frozen=True)
class Payments:
    """Columns as arrays, sorted by card, then time. `start` is where each row's card begins."""

    card: Ints
    start: Ints
    paid_at_ms: Ints
    amount_cents: Ints
    category: Ints
    home_lat: Floats
    home_long: Floats
    merchant_lat: Floats
    merchant_long: Floats
    is_fraud: Mask
    payment_id: NDArray[np.str_]

    def __len__(self) -> int:
        return len(self.card)


def to_payments(frame: pl.DataFrame) -> Payments:
    unknown = set(frame["category"].unique()) - set(CATEGORIES)
    if unknown:
        raise ValueError(f"unknown categories: {sorted(unknown)}")
    ordered = frame.sort("card_id", "paid_at_ms", "payment_id")
    card = ordered["card_id"].rank("dense").to_numpy().astype(np.int64)
    first = np.flatnonzero(np.r_[True, card[1:] != card[:-1]])
    start = np.repeat(first, np.diff(np.r_[first, len(card)]))
    codes = {name: code for code, name in enumerate(CATEGORIES)}
    return Payments(
        card=card,
        start=start.astype(np.int64),
        paid_at_ms=ordered["paid_at_ms"].to_numpy(),
        amount_cents=ordered["amount_cents"].to_numpy(),
        category=ordered["category"].replace_strict(codes, return_dtype=pl.Int64).to_numpy(),
        home_lat=ordered["home_lat"].to_numpy(),
        home_long=ordered["home_long"].to_numpy(),
        merchant_lat=ordered["merchant_lat"].to_numpy(),
        merchant_long=ordered["merchant_long"].to_numpy(),
        is_fraud=ordered["is_fraud"].to_numpy(),
        payment_id=ordered["payment_id"].to_numpy(),
    )


def distance_km(lat1: Floats, long1: Floats, lat2: Floats, long2: Floats) -> Floats:
    """Shortest way over the earth's surface (haversine)."""
    phi1, phi2 = np.radians(lat1), np.radians(lat2)
    a = (
        np.sin((phi2 - phi1) / 2) ** 2
        + np.cos(phi1) * np.cos(phi2) * np.sin(np.radians(long2 - long1) / 2) ** 2
    )
    return np.asarray(2 * EARTH_RADIUS_KM * np.arcsin(np.sqrt(np.minimum(a, 1.0))))


def build_features(p: Payments) -> Floats:
    """One row per payment, in the order of FEATURES."""
    n = len(p)
    row = np.arange(n)
    oldest = np.maximum(p.start, row - HISTORY)  # first payment that may still be in the list
    count = row - oldest
    has_past = count > 0
    last = np.maximum(row - 1, 0)

    # Running totals turn "sum of rows a to b" into one subtraction.
    total = np.r_[0, np.cumsum(p.amount_cents)]
    first_1h = np.maximum(oldest, _first_since(p, HOUR_MS))
    first_24h = np.maximum(oldest, _first_since(p, DAY_MS))
    mean = np.where(has_past, (total[row] - total[oldest]) / np.maximum(count, 1), -1.0)
    same_count, same_sum = _same_category(p, oldest)

    columns = {
        "amount_cents": p.amount_cents,
        "category": p.category,
        "hour_utc": p.paid_at_ms // HOUR_MS % 24,
        "weekday": (p.paid_at_ms // DAY_MS + 3) % 7,  # 1 January 1970 was a Thursday; Monday is 0
        "home_distance_km": distance_km(p.home_lat, p.home_long, p.merchant_lat, p.merchant_long),
        "seconds_since_last": np.where(has_past, (p.paid_at_ms - p.paid_at_ms[last]) // 1000, -1),
        "last_distance_km": np.where(
            has_past,
            distance_km(p.merchant_lat[last], p.merchant_long[last], p.merchant_lat, p.merchant_long),
            -1.0,
        ),
        "payments_1h": row - first_1h,
        "payments_24h": row - first_24h,
        "spent_24h_cents": total[row] - total[first_24h],
        "mean_amount_cents": mean,
        "amount_to_mean": np.where(has_past, p.amount_cents / np.maximum(mean, 1.0), -1.0),
        "category_payments": same_count,
        "category_mean_cents": np.where(same_count > 0, same_sum / np.maximum(same_count, 1), -1.0),
    }
    return np.column_stack([np.asarray(columns[name], dtype=np.float64) for name in FEATURES])


def _first_since(p: Payments, window_ms: int) -> Ints:
    """For each row, the first row of the same card that is at most `window_ms` older."""
    # One number that grows with card and time lets a single sorted search handle every card.
    span = int(p.paid_at_ms.max() - p.paid_at_ms.min()) + window_ms + 1
    key = p.card * span + (p.paid_at_ms - p.paid_at_ms.min())
    return np.asarray(np.searchsorted(key, key - window_ms, side="left"), dtype=np.int64)


def _same_category(p: Payments, oldest: Ints) -> tuple[Ints, Ints]:
    count = np.zeros(len(p), dtype=np.int64)
    amount = np.zeros(len(p), dtype=np.int64)
    row = np.arange(len(p))
    for code in range(len(CATEGORIES)):
        is_code = p.category == code
        counts = np.r_[0, np.cumsum(is_code)]
        sums = np.r_[0, np.cumsum(np.where(is_code, p.amount_cents, 0))]
        count[is_code] = (counts[row] - counts[oldest])[is_code]
        amount[is_code] = (sums[row] - sums[oldest])[is_code]
    return count, amount
