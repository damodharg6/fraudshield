"""Send the sample payments of 24 simulated cards to the running system (make up).

Each card's payments go in order of time. Running it twice is safe, because a repeated payment is ignored.
"""

import json
import os
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

FILE = Path(__file__).resolve().parents[2] / "frontend" / "public" / "practice.json"
API = f"http://127.0.0.1:{os.environ.get('API_PORT', '8020')}"
DECISIONS = f"http://127.0.0.1:{os.environ.get('DECISION_PORT', '8021')}"


def ask(url: str, body: dict | None = None) -> tuple[int, dict]:
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(url, data, {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=20) as answer:
            return answer.status, json.load(answer)
    except urllib.error.HTTPError as error:
        return error.code, {}
    except urllib.error.URLError as error:
        if isinstance(error.reason, ConnectionRefusedError):
            raise SystemExit("FraudShield is not running. Start it with: make up") from None
        raise


def read() -> dict:
    return json.loads(FILE.read_text())


def block_from() -> float:
    model = FILE.parents[2] / "ai" / "model" / "model.json"
    return json.loads(model.read_text())["block_from"]


def request_of(card: str, payment: list, categories: list[str]) -> dict:
    payment_id, paid_at_ms, paise, category, merchant, lat, long, *_ = payment
    return {
        "paymentId": payment_id,
        "cardId": card,
        "amountPaise": paise,
        "category": categories[category],
        "merchant": merchant,
        "merchantLat": lat,
        "merchantLong": long,
        "paidAt": datetime.fromtimestamp(paid_at_ms / 1000, UTC).isoformat(),
    }


def send_all(sample: dict) -> int:
    def send_card(card: dict) -> int:
        for payment in card["payments"]:
            status, _ = ask(f"{API}/payments", request_of(card["id"], payment, sample["categories"]))
            if status != 202:
                raise SystemExit(f"FAILED: the payment API answered {status}")
        return len(card["payments"])

    with ThreadPoolExecutor(8) as together:
        return sum(together.map(send_card, sample["cards"]))


def wait_for(payment_id: str, seconds: float = 60) -> dict:
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        status, body = ask(f"{DECISIONS}/decisions/{payment_id}")
        if status == 200:
            return body["decision"]
        time.sleep(0.05)
    raise SystemExit(f"FAILED: no decision for {payment_id}")


if __name__ == "__main__":
    everything = read()
    count = send_all(everything)
    for each in everything["cards"]:
        wait_for(each["payments"][-1][0])
    sys.stdout.write(f"{count} payments sent and decided\n")
