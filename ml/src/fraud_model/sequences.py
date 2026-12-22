"""The transformer's view: the card's last 50 payments and this one, as a sequence of 51 steps.

LightGBM gets hand-made summaries (counts, sums, averages). The transformer gets the raw steps and has to find
the useful patterns itself. Both use exactly the same 50 payments, so the comparison is fair.
"""

from typing import TYPE_CHECKING

import numpy as np

from fraud_model.schema import FEATURES, HISTORY, MONEY_UNIT, Floats, Floats32, Ints

if TYPE_CHECKING:
    from fraud_model.features import Payments

NUMBERS = 8  # how many numbers describe one step, besides its category


def step_numbers(features: Floats) -> Floats32:
    """Each payment as 8 small numbers. Every one is known at the moment of that payment."""
    column = {name: features[:, index] for index, name in enumerate(FEATURES)}
    hour = 2 * np.pi * column["hour_utc"] / 24
    day = 2 * np.pi * column["weekday"] / 7
    # Logarithms, because 10 to 100 matters as much as 1,000 to 10,000. The constants bring values near 0.
    numbers = (
        np.log1p(column["amount_paise"] / MONEY_UNIT) / 2 - 4,
        np.sin(hour),
        np.cos(hour),
        np.sin(day),
        np.cos(day),
        np.log1p(np.maximum(column["seconds_since_last"], 0)) / 4 - 2,
        column["home_distance_km"] / 100,
        np.maximum(column["last_distance_km"], 0) / 100,
    )
    return np.column_stack(numbers).astype(np.float32)


def window_rows(payments: "Payments", rows: Ints, history: int = HISTORY) -> Ints:
    """For each payment, the rows of its steps (51), oldest first. Missing steps at the end are -1."""
    oldest = np.maximum(payments.start[rows], rows - history)
    steps = oldest[:, None] + np.arange(history + 1)
    return np.where(steps <= rows[:, None], steps, -1)
