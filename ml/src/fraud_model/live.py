"""Scores one payment at a time, with the same steps as in training.

It reads three files: the trees, the transformer (as ONNX, so PyTorch is not needed here) and model.json
with the cut-offs.
"""

import json
from dataclasses import dataclass
from pathlib import Path

import lightgbm as lgb
import numpy as np
import onnxruntime as ort

from fraud_model.schema import CATEGORIES, FEATURES, HISTORY, STEPS, Floats, mix_chances
from fraud_model.sequences import NUMBERS, step_numbers

HOUR_MS = 3_600_000
DAY_MS = 24 * HOUR_MS
REASONS = 4


@dataclass(frozen=True)
class Step:
    """An earlier payment, as the decision service remembers it."""

    paid_at_ms: int
    amount_cents: int
    category: str
    seconds_since_last: int
    home_distance_km: float
    last_distance_km: float


@dataclass(frozen=True)
class Reason:
    feature: str
    weight: float  # in log-odds: positive pushes towards fraud, negative away from it


class LiveModel:
    def __init__(self, folder: Path) -> None:
        settings = json.loads((folder / "model.json").read_text())
        self.version: str = settings["version"]
        self.review_from: float = settings["review_from"]
        self.block_from: float = settings["block_from"]
        self.share: float = settings["transformer_share"]
        self.trees = lgb.Booster(model_file=folder / "trees.txt")
        options = ort.SessionOptions()
        # One payment is little work. More threads would only wait for each other.
        options.intra_op_num_threads = 1
        options.inter_op_num_threads = 1
        self.transformer = ort.InferenceSession(
            folder / "transformer.onnx", options, providers=["CPUExecutionProvider"]
        )

    def score(self, features: Floats, history: list[Step]) -> tuple[float, list[Reason]]:
        """Features in the order of FEATURES, and up to 50 earlier payments, oldest first."""
        if features.shape != (len(FEATURES),) or len(history) > HISTORY:
            raise ValueError("wrong number of features or too much history")
        trees = np.asarray(self.trees.predict(features[None], num_threads=1))
        chance = float(mix_chances(trees, self._transformer_chance(features, history), self.share)[0])
        # Reasons take five times longer than the chance itself, and nobody asks why a payment was approved.
        return chance, self._reasons(features) if chance >= self.review_from else []

    def _reasons(self, features: Floats) -> list[Reason]:
        """How much each feature moved the trees (SHAP values). The transformer has no such simple list."""
        parts = np.asarray(self.trees.predict(features[None], pred_contrib=True, num_threads=1))[0]
        moved = parts[:-1]  # the last value is the model's average answer
        strongest = np.argsort(-np.abs(moved))[:REASONS]
        return [Reason(FEATURES[i], round(float(moved[i]), 3)) for i in strongest]

    def _transformer_chance(self, features: Floats, history: list[Step]) -> Floats:
        steps = np.vstack([_step_features(history), features[None]])
        numbers = np.zeros((1, STEPS, NUMBERS), dtype=np.float32)
        category = np.zeros((1, STEPS), dtype=np.int64)
        numbers[0, : len(steps)] = step_numbers(steps)
        category[0, : len(steps)] = steps[:, FEATURES.index("category")]
        given = {"numbers": numbers, "category": category, "last": np.array([len(steps) - 1])}
        return np.asarray(self.transformer.run(None, given)[0], dtype=np.float64)


def _step_features(history: list[Step]) -> Floats:
    """Only the features the transformer reads. The others stay "not a number", so a wrong use is noticed."""
    table = np.full((len(history), len(FEATURES)), np.nan)
    for row, step in enumerate(history):
        values = {
            "amount_cents": step.amount_cents,
            "category": CATEGORIES.index(step.category),
            "hour_utc": step.paid_at_ms // HOUR_MS % 24,
            "weekday": (step.paid_at_ms // DAY_MS + 3) % 7,
            "home_distance_km": step.home_distance_km,
            "seconds_since_last": step.seconds_since_last,
            "last_distance_km": step.last_distance_km,
        }
        for name, value in values.items():
            table[row, FEATURES.index(name)] = value
    return table
