"""Split payments by time, never at random: learn from the past, choose on the next months, test on the last.

A random split would put payments of the same fraud in both parts, and the test would look too good.
"""

from datetime import UTC, datetime

from fraud_model.schema import Ints, Mask

VALIDATION_FROM = datetime(2025, 7, 1, tzinfo=UTC)
TEST_FROM = datetime(2025, 10, 1, tzinfo=UTC)


def split_by_time(paid_at_ms: Ints) -> tuple[Mask, Mask, Mask]:
    validation = VALIDATION_FROM.timestamp() * 1000
    test = TEST_FROM.timestamp() * 1000
    return (
        paid_at_ms < validation,
        (paid_at_ms >= validation) & (paid_at_ms < test),
        paid_at_ms >= test,
    )
