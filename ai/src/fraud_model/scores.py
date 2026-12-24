"""How good a model is. Fraud is rare, so accuracy is useless: "never fraud" would be 99.5% right."""

from dataclasses import asdict, dataclass

import numpy as np
from sklearn.metrics import average_precision_score, precision_recall_curve

from fraud_model.schema import Floats, Ints
from fraud_model.schema import Mask as Labels


@dataclass(frozen=True)
class Scores:
    pr_auc: float  # 1 is perfect. A random guess gets the share of fraud, about 0.005
    cutoff: float
    precision: float  # of the payments we stop, how many are fraud
    recall: float  # of all fraud, how much we stop
    false_alarms_per_1000: float  # honest payments stopped, per 1,000 honest payments
    fraud_money_caught: float  # share of the stolen money that we stop

    def as_dict(self) -> dict[str, float]:
        return {name: round(value, 4) for name, value in asdict(self).items()}


def choose_cutoff(labels: Labels, chance: Floats, precision: float) -> float:
    """The lowest cut-off that still reaches this precision. Use it on validation data only."""
    reached, _, cutoffs = precision_recall_curve(labels, chance)
    good = np.flatnonzero(reached[:-1] >= precision)
    if len(good) == 0:
        raise ValueError(f"no cut-off reaches a precision of {precision}")
    return float(cutoffs[good[0]])


def choose_review_cutoff(chance: Floats, block_from: float, reviews_per_1000: float) -> float:
    """People can check only so many payments. The lowest cut-off that stays inside that number."""
    waiting = np.sort(chance[chance < block_from])[::-1]
    return float(waiting[int(len(chance) * reviews_per_1000 / 1000) - 1])


def measure(labels: Labels, chance: Floats, amount_paise: Ints, cutoff: float) -> Scores:
    stopped = chance >= cutoff
    caught = int((stopped & labels).sum())
    false_alarms = int((stopped & ~labels).sum())
    return Scores(
        pr_auc=float(average_precision_score(labels, chance)),
        cutoff=cutoff,
        precision=caught / max(int(stopped.sum()), 1),
        recall=caught / int(labels.sum()),
        false_alarms_per_1000=1000 * false_alarms / int((~labels).sum()),
        fraud_money_caught=float(amount_paise[stopped & labels].sum() / amount_paise[labels].sum()),
    )


def by_theft(card: Ints, paid_at_ms: Ints, chance: Floats, block_from: float) -> dict[str, float]:
    """When is a theft noticed? Give it the fraud payments only, sorted by card and time.

    A theft is a group of frauds on one card with less than seven days between them. In real life the card is
    closed after the first block, so the first payments count most.
    """
    week = 7 * 24 * 3_600_000
    is_new = np.r_[True, (card[1:] != card[:-1]) | (np.diff(paid_at_ms) > week)]
    begins = np.flatnonzero(is_new)
    noticed_at = []  # 1 means at the first stolen payment
    for begin, end in zip(begins, np.r_[begins[1:], len(card)], strict=True):
        blocked = np.flatnonzero(chance[begin:end] >= block_from)
        noticed_at.append(int(blocked[0]) + 1 if len(blocked) else len(card) + 1)
    noticed = np.array(noticed_at)
    return {
        "thefts": len(begins),
        **{f"stopped_by_payment_{n}": round(float((noticed <= n).mean()), 4) for n in (1, 2, 3)},
    }
