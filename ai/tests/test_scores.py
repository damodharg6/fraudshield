import numpy as np
import pytest

from fraud_model.schema import mix_chances
from fraud_model.scores import by_theft, choose_cutoff, choose_review_cutoff, measure
from fraud_model.split import TEST_FROM, VALIDATION_FROM, split_by_time

LABELS = np.array([False, False, False, False, True, True])
CHANCE = np.array([0.1, 0.2, 0.3, 0.8, 0.7, 0.9])
AMOUNT = np.array([100, 100, 100, 100, 100, 900])


def test_cutoff_is_the_lowest_that_reaches_the_precision() -> None:
    assert choose_cutoff(LABELS, CHANCE, 0.6) == 0.7
    assert choose_cutoff(LABELS, CHANCE, 1.0) == 0.9


def test_an_impossible_precision_is_an_error() -> None:
    with pytest.raises(ValueError, match="no cut-off"):
        choose_cutoff(np.array([True, False]), np.array([0.1, 0.9]), 0.9)


def test_scores_are_counted_by_hand() -> None:
    scores = measure(LABELS, CHANCE, AMOUNT, cutoff=0.8)
    assert (scores.precision, scores.recall) == (0.5, 0.5)
    assert scores.false_alarms_per_1000 == 250
    assert scores.fraud_money_caught == 0.9


def test_split_has_no_overlap_and_keeps_the_order_of_time() -> None:
    limits = [int(d.timestamp() * 1000) for d in (VALIDATION_FROM, TEST_FROM)]
    times = np.array([limits[0] - 1, limits[0], limits[1] - 1, limits[1]])
    train, validation, test = split_by_time(times)
    assert train.tolist() == [True, False, False, False]
    assert validation.tolist() == [False, True, True, False]
    assert test.tolist() == [False, False, False, True]


def test_the_review_cutoff_never_asks_people_to_check_more_than_they_can() -> None:
    chance = np.linspace(0, 1, 10_001)
    review_from = choose_review_cutoff(chance, block_from=0.9, reviews_per_1000=5)
    assert ((chance >= review_from) & (chance < 0.9)).sum() == 50


def test_a_mix_stays_between_its_two_models_and_never_breaks_at_0_or_1() -> None:
    trees, transformer = np.array([0.2, 0.0, 1.0]), np.array([0.8, 1.0, 1.0])
    mixed = mix_chances(trees, transformer, share=0.5)
    assert mixed[:2].tolist() == pytest.approx([0.5, 0.5])
    assert mixed[2] > 0.999


def test_a_theft_is_a_group_of_frauds_and_counts_once() -> None:
    day = 24 * 3_600_000
    card = np.array([1, 1, 1, 1, 2, 2])
    paid_at = np.array([0, 1, 2, 30, 0, 1]) * day  # card 1 is stolen twice, card 2 once
    chance = np.array([0.1, 0.9, 0.9, 0.9, 0.1, 0.1])
    result = by_theft(card, paid_at, chance, block_from=0.5)
    assert result["thefts"] == 3
    assert result["stopped_by_payment_1"] == pytest.approx(1 / 3, abs=1e-4)
    assert result["stopped_by_payment_2"] == pytest.approx(2 / 3, abs=1e-4)
    assert result["stopped_by_payment_3"] == pytest.approx(2 / 3, abs=1e-4)
