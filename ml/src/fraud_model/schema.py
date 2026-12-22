"""Names and limits that training and the live service share. It needs only numpy, so the service is small."""

import numpy as np
from numpy.typing import NDArray

HISTORY = 50  # how many earlier payments of a card we look at
STEPS = HISTORY + 1  # those, and the payment itself
MONEY_UNIT = 90  # paise. Logarithms count money in this unit, so "no money" and a small payment stay close.

# The position in this list is the code the models learned. Category.java has the same order.
CATEGORIES = (
    "entertainment",
    "food_dining",
    "gas_transport",
    "grocery_net",
    "grocery_pos",
    "health_fitness",
    "home",
    "kids_pets",
    "misc_net",
    "misc_pos",
    "personal_care",
    "shopping_net",
    "shopping_pos",
    "travel",
)

FEATURES = (
    "amount_paise",
    "category",
    "hour_utc",
    "weekday",
    "home_distance_km",
    "seconds_since_last",
    "last_distance_km",
    "payments_1h",
    "payments_24h",
    "spent_24h_paise",
    "mean_amount_paise",
    "amount_to_mean",
    "category_payments",
    "category_mean_paise",
)

Floats = NDArray[np.float64]
Floats32 = NDArray[np.float32]
Ints = NDArray[np.int64]
Mask = NDArray[np.bool_]


def mix_chances(trees: Floats, transformer: Floats, share: float) -> Floats:
    """One chance from two models. Averaging log-odds lets a very sure model count for more."""
    both = share * _log_odds(transformer) + (1 - share) * _log_odds(trees)
    return np.asarray(1 / (1 + np.exp(-both)))


def _log_odds(chance: Floats) -> Floats:
    safe = np.clip(chance, 1e-7, 1 - 1e-7)
    return np.asarray(np.log(safe / (1 - safe)))
