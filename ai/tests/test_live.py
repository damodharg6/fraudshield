import json
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from fraud_model.live import LiveModel, Step
from fraud_model.schema import FEATURES
from fraud_model.serve import MODEL_FOLDER, app

EXAMPLES = json.loads(Path(__file__).with_name("live_examples.json").read_text())


def test_the_saved_model_gives_the_same_chance_as_in_training() -> None:
    model = LiveModel(MODEL_FOLDER)
    for example in EXAMPLES:
        chance, _ = model.score(np.array(example["features"]), [Step(**step) for step in example["history"]])
        if example["chance"] is None:  # the first payment of a card, from the training months
            assert 0 <= chance <= 1
        else:
            assert chance == pytest.approx(example["chance"], abs=1e-4)


def test_the_service_answers_with_a_chance_and_the_strongest_reasons_first() -> None:
    example = EXAMPLES[0]
    history = [{_camel(name): value for name, value in step.items()} for step in example["history"]]
    # The decision service sends more fields than we need.
    history = [step | {"paymentId": "p1", "merchantLat": 1.0} for step in history]
    answer = TestClient(app).post("/score", json={"features": example["features"], "history": history})
    assert answer.status_code == 200
    body = answer.json()
    assert body["chance"] == pytest.approx(example["chance"], abs=1e-4)
    assert 0 < body["reviewFrom"] < body["blockFrom"] < 1
    assert body["reasons"], "this payment is fraud, so it needs reasons"
    weights = [abs(reason["weight"]) for reason in body["reasons"]]
    assert weights == sorted(weights, reverse=True)
    assert {reason["feature"] for reason in body["reasons"]} <= set(FEATURES)


@pytest.mark.parametrize("features", [[1.0] * 13, [1.0] * 15, ["x"] * 14])
def test_the_service_refuses_a_question_it_cannot_understand(features: list[object]) -> None:
    answer = TestClient(app).post("/score", json={"features": features, "history": []})
    assert answer.status_code == 422


def _camel(name: str) -> str:
    first, *rest = name.split("_")
    return first + "".join(word.capitalize() for word in rest)
