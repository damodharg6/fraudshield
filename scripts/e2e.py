"""Sends payments to the running system (make up) and checks the decisions. It uses only Python's own library."""

import json
import os
import sys
import time
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

API = f"http://127.0.0.1:{os.environ.get('API_PORT', '8020')}"
DECISIONS = f"http://127.0.0.1:{os.environ.get('DECISION_PORT', '8021')}"
CARD = "card-0007"


def ask(url: str, body: dict | None = None) -> tuple[int, dict]:
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(url, data, {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=20) as answer:
            return answer.status, json.load(answer)
    except urllib.error.HTTPError as error:
        return error.code, {}


def payment(cents: int, category: str, at: datetime) -> dict:
    return {
        "paymentId": str(uuid.uuid4()),
        "cardId": CARD,
        "amountCents": cents,
        "category": category,
        "merchant": "Test Shop",
        "merchantLat": 40.0,
        "merchantLong": -75.0,
        "paidAt": at.isoformat(),
    }


def decision(payment_id: str) -> dict:
    end = time.monotonic() + 30
    while time.monotonic() < end:
        status, body = ask(f"{DECISIONS}/decisions/{payment_id}")
        if status == 200:
            return body["decision"]
        time.sleep(0.05)
    raise SystemExit(f"FAILED: no decision for {payment_id}")


def check(name: str, ok: bool, detail: object) -> None:
    sys.stdout.write(f"{'ok    ' if ok else 'FAILED'} {name}: {detail}\n")
    if not ok:
        raise SystemExit(1)


def main() -> None:
    noon = datetime.now(UTC).replace(hour=12, minute=0, second=0, microsecond=0) - timedelta(days=2)
    for number in range(12):  # an ordinary history: small purchases in the daytime
        usual = payment(2500 + 100 * number, "grocery_pos", noon + timedelta(hours=number // 4, minutes=number))
        check("payment accepted", ask(f"{API}/payments", usual)[0] == 202, usual["amountCents"]) if number == 0 else ask(
            f"{API}/payments", usual
        )
    normal = decision(usual["paymentId"])
    check("ordinary payment is approved", normal["outcome"] == "APPROVE", f"chance {normal['chance']:.4f}")
    check("the model decided, not the rules", normal["version"].startswith("mix-"), normal["version"])

    night = noon + timedelta(hours=11)
    strange = payment(98_000, "shopping_net", night)
    ask(f"{API}/payments", strange)
    stopped = decision(strange["paymentId"])
    reasons = ", ".join(reason["feature"] for reason in stopped["reasons"])
    check("large payment at night is stopped", stopped["outcome"] == "BLOCK", f"chance {stopped['chance']:.4f}, {reasons}")

    same = payment(3000, "home", night + timedelta(hours=14))
    with ThreadPoolExecutor(50) as together:
        codes = set(together.map(lambda _: ask(f"{API}/payments", same)[0], range(50)))
    check("50 sends of one payment are all accepted", codes == {202}, codes)
    decision(same["paymentId"])
    after = payment(3100, "home", night + timedelta(hours=14, minutes=5))
    ask(f"{API}/payments", after)
    count = decision(after["paymentId"])["features"]["payments1h"]
    check("and count as one payment", count == 1, f"{count} payment in the last hour")


if __name__ == "__main__":
    main()
