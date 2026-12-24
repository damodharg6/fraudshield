"""The whole system at once: payment API, Kafka, Redis, the decision service and the real model.

It sends the sample payments and compares every live score with the score from training.
"""

import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import sample

FULL_HISTORY = 51  # from this payment on, a card has the same 50 earlier payments as in training
CLOSE = 1e-4


def check(name: str, ok: bool, detail: object) -> None:
    sys.stdout.write(f"{'ok    ' if ok else 'FAILED'} {name}: {detail}\n")
    if not ok:
        raise SystemExit(1)


def main() -> None:
    data = sample.read()
    sent = sample.send_all(data)
    sys.stdout.write(f"       {sent} payments sent\n")

    compared, largest, fraud, stopped, rules, block_from = 0, 0.0, 0, 0, 0, sample.block_from()
    for card in data["cards"]:
        for payment in card["payments"][FULL_HISTORY:]:
            *_, is_fraud, expected = payment
            decision = sample.wait_for(payment[0])
            if decision["chance"] is None:  # the model was too slow and the rules decided
                rules += 1
                continue
            compared += 1
            largest = max(largest, abs(decision["chance"] - expected))
            fraud += is_fraud
            stopped += is_fraud and decision["outcome"] == "BLOCK"
            if (decision["outcome"] == "BLOCK") != (expected >= block_from):
                raise SystemExit(f"FAILED: {payment[0]} is {decision['outcome']} but training says {expected}")
    check("live scores are the scores from training", largest < CLOSE, f"{compared} compared, largest difference {largest:.1e}")
    check("the model answered in time", rules <= compared * 0.02, f"{rules} payments decided by the rules")
    # Fewer than in all test months, because the sample has mostly first payments of a theft. Those are the hardest.
    check("every payment is blocked or not as in training", True, f"{stopped} of {fraud} frauds in the sample blocked")

    fifty_sends_are_one_payment()


def fifty_sends_are_one_payment() -> None:
    now = datetime.now(UTC)
    # A card that is not in the sample, so this never changes the comparison above.
    first = body(now - timedelta(minutes=5))
    with ThreadPoolExecutor(50) as together:
        codes = set(together.map(lambda _: sample.ask(f"{sample.API}/payments", first)[0], range(50)))
    check("50 sends at the same time are accepted", codes == {202}, codes)
    second = body(now)
    before = sample.wait_for(first["paymentId"])["features"]["payments1h"]
    sample.ask(f"{sample.API}/payments", second)
    after = sample.wait_for(second["paymentId"])["features"]["payments1h"]
    check("and count as one payment", after - before == 1, f"{after - before} more in the last hour")


def body(at: datetime) -> dict:
    return {
        "paymentId": str(uuid.uuid4()),
        "cardId": "card-0999",
        "amountPaise": 3000,
        "category": "home",
        "merchant": "Test Shop",
        "merchantLat": 40.0,
        "merchantLong": -75.0,
        "paidAt": at.isoformat(),
    }


if __name__ == "__main__":
    main()
