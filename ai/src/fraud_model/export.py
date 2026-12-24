"""Turn the trained models into the files the live service reads, and prove that they give the same answers.

python -m fraud_model.export
"""

import csv
import hashlib
import json
import shutil
import subprocess
import sys
from dataclasses import asdict

import numpy as np

from fraud_model.live import LiveModel, Step
from fraud_model.schema import CATEGORIES, FEATURES, HISTORY, Floats, Ints
from fraud_model.scores import choose_review_cutoff
from fraud_model.train import MODEL, ROOT, SEED, WORK, Data

LIVE_EXAMPLES = ROOT / "ai" / "tests" / "live_examples.json"
JAVA_EXAMPLES = ROOT / "backend" / "decision-service" / "src" / "test" / "resources" / "feature-examples.csv"
REVIEWS_PER_1000 = 1.0  # how many payments people have time to check
LARGEST_DIFFERENCE = 1e-4


def main() -> int:
    data = Data()
    chance = np.load(WORK / "mix-chance.npy")
    MODEL.mkdir(exist_ok=True)
    shutil.copyfile(WORK / "lightgbm.txt", MODEL / "trees.txt")
    files = [str(WORK / "transformer.pt"), str(MODEL / "transformer.onnx")]
    convert = [sys.executable, "-m", "fraud_model.to_onnx", *files]
    subprocess.run(convert, check=True)  # noqa: S603
    write_settings(data, chance)

    model = LiveModel(MODEL)
    rows = np.random.default_rng(SEED).choice(np.flatnonzero(data.test), 2000, replace=False)
    live = np.array([model.score(data.features[row], history(data, row))[0] for row in rows])
    difference = float(np.abs(live - chance[rows]).max())
    sys.stdout.write(f"largest difference between live and offline chance in 2,000: {difference:.2e}\n")
    if difference > LARGEST_DIFFERENCE:
        raise SystemExit("The live model does not match the trained model")

    outcomes = three_outcomes(data, chance, model)
    outcomes["largest_live_difference"] = difference
    (WORK / "outcomes.json").write_text(json.dumps(outcomes, indent=2) + "\n")
    sys.stdout.write(json.dumps(outcomes, indent=2) + "\n")
    write_live_examples(data, chance, rows)
    write_java_examples(data)
    return 0


def write_settings(data: Data, chance: Floats) -> None:
    block_from = json.loads((WORK / "mix-scores.json").read_text())["validation"]["cutoff"]
    # The version names the trained files. The ONNX file is no use for this: each export differs a little.
    content = b"".join((WORK / name).read_bytes() for name in ("lightgbm.txt", "transformer.pt"))
    settings = {
        "version": f"mix-{hashlib.sha256(content).hexdigest()[:8]}",
        "transformer_share": json.loads((WORK / "mix-share.json").read_text()),
        "review_from": round(choose_review_cutoff(chance[data.validation], block_from, REVIEWS_PER_1000), 4),
        "block_from": block_from,
    }
    (MODEL / "model.json").write_text(json.dumps(settings, indent=2) + "\n")


def history(data: Data, row: int) -> list[Step]:
    p = data.payments
    column = {name: index for index, name in enumerate(FEATURES)}
    return [
        Step(
            paid_at_ms=int(p.paid_at_ms[past]),
            amount_paise=int(p.amount_paise[past]),
            category=CATEGORIES[p.category[past]],
            seconds_since_last=int(data.features[past, column["seconds_since_last"]]),
            home_distance_km=float(data.features[past, column["home_distance_km"]]),
            last_distance_km=float(data.features[past, column["last_distance_km"]]),
        )
        for past in range(max(int(p.start[row]), row - HISTORY), row)
    ]


def three_outcomes(data: Data, chance: Floats, model: LiveModel) -> dict[str, float]:
    """What happens to the payments of the test months: stopped, checked by a person, or approved."""
    labels, score = data.labels[data.test], chance[data.test]
    blocked = score >= model.block_from
    checked = ~blocked & (score >= model.review_from)
    return {
        "fraud_blocked": round(float((blocked & labels).sum() / labels.sum()), 4),
        "fraud_sent_to_a_person": round(float((checked & labels).sum() / labels.sum()), 4),
        "fraud_missed": round(float((~blocked & ~checked & labels).sum() / labels.sum()), 4),
        "reviews_per_1000_payments": round(float(1000 * checked.mean()), 3),
        "honest_blocked_per_1000": round(float(1000 * (blocked & ~labels).sum() / (~labels).sum()), 3),
    }


def write_live_examples(data: Data, chance: Floats, rows: Ints) -> None:
    """A few real questions and answers, so a test can check the saved model without the large data file."""
    fraud = [row for row in rows if data.labels[row]][:4]
    new_card = [int(data.payments.start[rows[0]])]
    chosen = [int(row) for row in [*fraud, *rows[:4]]]
    examples = [
        {
            "features": data.features[row].tolist(),
            "history": [asdict(step) for step in history(data, row)],
            "chance": float(chance[row]) if row not in new_card else None,
        }
        for row in chosen + new_card
    ]
    LIVE_EXAMPLES.write_text(json.dumps(examples) + "\n")


def write_java_examples(data: Data) -> None:
    """The first 200 payments of three cards that had fraud, with the features Python gave them."""
    p = data.payments
    first, count = np.unique(p.start, return_counts=True)
    had_fraud = np.array([p.is_fraud[start : start + 200].any() for start in first])
    starts = first[had_fraud & (count >= 200)][:3]
    places = ("home_lat", "home_long", "merchant_lat", "merchant_long")
    head = ["payment_id", "card_id", "paid_at_ms", "amount_paise", "category", *places, *FEATURES]
    JAVA_EXAMPLES.parent.mkdir(parents=True, exist_ok=True)
    with JAVA_EXAMPLES.open("w", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(head)
        for row in (row for start in starts for row in range(start, start + 200)):
            whole = [p.payment_id[row], p.card[row], p.paid_at_ms[row], p.amount_paise[row]]
            decimals = [getattr(p, name)[row] for name in places] + list(data.features[row])
            writer.writerow(
                [*whole, CATEGORIES[p.category[row]], *(repr(float(value)) for value in decimals)]
            )


if __name__ == "__main__":
    raise SystemExit(main())
