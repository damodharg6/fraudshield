import numpy as np
import polars as pl
import torch
from test_features import START, payment

from fraud_model.features import build_features, to_payments
from fraud_model.schema import CATEGORIES, HISTORY, STEPS
from fraud_model.sequences import NUMBERS, step_numbers, window_rows
from fraud_model.transformer import PaymentTransformer


def test_a_window_holds_the_same_card_in_order_and_ends_with_the_payment() -> None:
    rows = [payment(n, card=card, at=START + n * 1000) for card in "ab" for n in range(60)]
    payments = to_payments(pl.DataFrame(rows))
    windows = window_rows(payments, np.array([0, 59, 60, 61]))
    assert windows[0].tolist() == [0] + [-1] * HISTORY
    assert windows[1].tolist() == list(range(9, 60))
    assert windows[2].tolist() == [60] + [-1] * HISTORY  # card b never sees card a
    assert windows[3][:3].tolist() == [60, 61, -1]


def test_the_model_cannot_see_later_payments() -> None:
    torch.manual_seed(1)
    model = PaymentTransformer().eval()
    numbers = torch.randn(1, STEPS, NUMBERS)
    category = torch.randint(len(CATEGORIES), (1, STEPS))
    before = model(numbers, category)[0, :20]
    numbers[0, 20:] += 5
    category[0, 20:] = 0
    after = model(numbers, category)[0, :20]
    assert torch.allclose(before, after, atol=1e-5)


def test_step_numbers_are_small_and_never_missing() -> None:
    rows = [payment(1), payment(2, at=START + 1, amount_paise=5_000_000, merchant_lat=60.0)]
    numbers = step_numbers(build_features(to_payments(pl.DataFrame(rows))))
    assert numbers.shape == (2, NUMBERS)
    assert np.isfinite(numbers).all()
    assert np.abs(numbers).max() < 100
