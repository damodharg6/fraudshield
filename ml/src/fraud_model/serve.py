"""The model as a small web service. Only the decision service calls it.

uvicorn fraud_model.serve:app
"""

import os
from pathlib import Path
from typing import Annotated, Literal

import numpy as np
from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from fraud_model.live import LiveModel, Step
from fraud_model.schema import CATEGORIES, FEATURES, HISTORY

MODEL_FOLDER = Path(os.environ.get("MODEL_FOLDER", Path(__file__).resolve().parents[2] / "model"))


class Message(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, allow_inf_nan=False)


class PastPayment(Message):
    paid_at_ms: int
    amount_cents: int
    category: Literal[CATEGORIES]  # type: ignore[valid-type]
    seconds_since_last: int
    home_distance_km: float
    last_distance_km: float


class Question(Message):
    features: Annotated[list[float], Field(min_length=len(FEATURES), max_length=len(FEATURES))]
    history: Annotated[list[PastPayment], Field(max_length=HISTORY)]


class ReasonOut(Message):
    feature: str
    weight: float


class Answer(Message):
    chance: float
    review_from: float
    block_from: float
    version: str
    reasons: list[ReasonOut]


app = FastAPI(title="FraudShield model", docs_url=None, redoc_url=None, openapi_url=None)
model = LiveModel(MODEL_FOLDER)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "UP", "version": model.version}


@app.post("/score")
async def score(question: Question) -> Answer:
    # "async" without "await" on purpose: this takes about a millisecond, and handing it to another thread
    # costs more than it saves.
    history = [Step(**past.model_dump()) for past in question.history]
    chance, reasons = model.score(np.array(question.features), history)
    return Answer(
        chance=chance,
        review_from=model.review_from,
        block_from=model.block_from,
        version=model.version,
        reasons=[ReasonOut(feature=reason.feature, weight=reason.weight) for reason in reasons],
    )
