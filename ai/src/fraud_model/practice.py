"""A small sample of the test months, for the practice page and for "make demo".

python -m fraud_model.practice
"""

import json

import numpy as np
import polars as pl

from fraud_model.export import history
from fraud_model.live import LiveModel
from fraud_model.schema import CATEGORIES, HISTORY
from fraud_model.train import DATA, MODEL, ROOT, SEED, WORK, Data

CARDS = 24
NEW_PAYMENTS = 9  # after 50 earlier ones
SAMPLE = ROOT / "frontend" / "public" / "practice.json"
EXAMPLES = ROOT / "frontend" / "src" / "model" / "examples.json"


def main() -> int:
    data = Data()
    p = data.payments
    random = np.random.default_rng(SEED)
    rows = np.arange(len(p))
    enough_history = rows - p.start >= HISTORY + NEW_PAYMENTS
    fraud_cards = np.unique(p.card[data.test & data.labels & enough_history])
    chance = np.load(WORK / "mix-chance.npy")  # so a test can compare the running system with training
    merchants = pl.read_parquet(DATA, columns=["payment_id", "merchant"])
    cards = []
    for card in random.permutation(fraud_cards)[:CARDS]:
        mine = rows[(p.card == card) & data.test & data.labels & enough_history]
        # The sample ends with this fraud or a few payments later, so frauds do not all sit at the end.
        end = min(int(mine[0]) + int(random.integers(1, 5)), int(rows[p.card == card][-1]) + 1)
        chosen = rows[end - HISTORY - NEW_PAYMENTS : end]
        cards.append(
            {
                "id": f"card-{card:04}",
                "home": [float(p.home_lat[end - 1]), float(p.home_long[end - 1])],
                "payments": [
                    [
                        str(p.payment_id[row]),
                        int(p.paid_at_ms[row]),
                        int(p.amount_paise[row]),
                        int(p.category[row]),
                        merchants.row(by_predicate=pl.col("payment_id") == p.payment_id[row])[1],
                        round(float(p.merchant_lat[row]), 4),
                        round(float(p.merchant_long[row]), 4),
                        int(p.is_fraud[row]),
                        round(float(chance[row]), 6),
                    ]
                    for row in chosen
                ],
            }
        )
    SAMPLE.parent.mkdir(parents=True, exist_ok=True)
    SAMPLE.write_text(json.dumps({"categories": CATEGORIES, "cards": cards}, separators=(",", ":")) + "\n")

    model = LiveModel(MODEL)
    tests = np.flatnonzero(data.test)
    some = [*random.choice(tests[data.labels[tests]], 12), *random.choice(tests, 12)]
    examples = []
    for row in some:
        past = history(data, row)
        answer, reasons = model.score(data.features[row], past)
        examples.append(
            {
                "features": data.features[row].tolist(),
                "history": [
                    [
                        s.paid_at_ms,
                        s.amount_paise,
                        CATEGORIES.index(s.category),
                        s.seconds_since_last,
                        s.home_distance_km,
                        s.last_distance_km,
                    ]
                    for s in past
                ],
                "chance": answer,
                "reasons": [[reason.feature, reason.weight] for reason in reasons],
            }
        )
    EXAMPLES.parent.mkdir(parents=True, exist_ok=True)
    EXAMPLES.write_text(json.dumps(examples, separators=(",", ":")) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
