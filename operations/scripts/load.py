"""How many payments a second can it decide, and what happens when a part stops? Needs "make up" first.

python3 operations/scripts/load.py          both tests, about 6 minutes
python3 operations/scripts/load.py speed    more and more payments a second, until decisions get slow
python3 operations/scripts/load.py failures stop one part after the other while payments keep coming

It writes docs/results/load.json. The payments are new and simulated, and they stay in the database.
"""

import json
import os
import platform
import re
import subprocess
import sys
import threading
import time
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RESULTS = ROOT / "docs" / "results" / "load.json"
CARDS = ROOT / "operations" / "loadtest" / "cards.json"
COMPOSE = os.environ.get("COMPOSE", "docker compose").split()
K6 = "grafana/k6:2.4.0"
RATES = (50, 100, 200, 300, 400, 500, 600)
SECONDS = 20
TOO_SLOW_MS = 1000
MACHINE = "GitHub Actions" if os.environ.get("GITHUB_ACTIONS") else f"{platform.system()} {platform.machine()}"
FAILURE_RATE, FAILURE_SECONDS = 50, 40


def compose(*words: str) -> str:
    return subprocess.run([*COMPOSE, *words], cwd=ROOT, check=True, capture_output=True, text=True).stdout


def sql(query: str) -> list[str]:
    ask = f'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -AtF, -c "{query}"'
    return compose("exec", "-T", "postgres", "sh", "-c", ask).strip().split(",")


def write_cards() -> None:
    lines = (ROOT / "backend/payment-api/src/main/resources/db/migration/V2__simulated_cards.sql").read_text()
    cards = [[c, float(lat), float(long)] for c, lat, long in re.findall(r"\('(card-\d+)', ([-\d.]+), ([-\d.]+)\)", lines)]
    CARDS.write_text(json.dumps(cards))


def send(run: str, rate: int, seconds: int) -> dict:
    """Send payments, wait until all of them have a decision, and measure both."""
    command = ["docker", "run", "--rm", "--network", "fraudshield_default", "-v", f"{ROOT / 'operations' / 'loadtest'}:/loadtest:ro"]
    command += ["-e", f"RUN={run}", "-e", f"RATE={rate}", "-e", f"DURATION={seconds}s", K6, "run", "--quiet"]
    done = subprocess.run([*command, "/loadtest/payments.js"], capture_output=True, text=True, check=False)
    found = re.search(r"RESULT (.+)", done.stdout)
    if not found:
        raise SystemExit(f"k6 failed:\n{done.stdout[-2000:]}\n{done.stderr[-2000:]}")
    result = json.loads(found[1])
    end = time.monotonic() + 120
    while time.monotonic() < end:
        if int(sql(f"SELECT count(*) FROM decisions.decision WHERE payment_id LIKE '{run}-%'")[0]) >= result["accepted"]:
            break
        time.sleep(0.5)
    wait = "1000 * extract(epoch FROM d.decided_at - d.received_at)"
    decided, rules, median, p95, p99, longest, saved = sql(
        f"SELECT count(d.payment_id), count(*) FILTER (WHERE d.payment_id IS NOT NULL AND d.chance IS NULL), "
        + ", ".join(f"percentile_cont({part}) WITHIN GROUP (ORDER BY {wait})" for part in (0.5, 0.95, 0.99))
        + f", max({wait}), count(*) FROM payments.payment p LEFT JOIN decisions.decision d USING (payment_id) "
        f"WHERE p.payment_id LIKE '{run}-%'"
    )
    return {
        "per_second": rate,
        "seconds": seconds,
        **result,
        "accept_ms": {name: round(ms, 1) for name, ms in result["accept_ms"].items()},
        "saved": int(saved),
        "decided": int(decided),
        "decided_by_rules": int(rules),
        "decision_ms": {
            name: round(float(ms), 1)
            for name, ms in (("median", median), ("p95", p95), ("p99", p99), ("max", longest))
        },
    }


def show(name: str, r: dict) -> None:
    sys.stdout.write(
        f"{name:<28} accepted {r['accepted']}/{r['sent']}  decided {r['decided']}  by rules {r['decided_by_rules']}  "
        f"decision median {r['decision_ms']['median']} ms, p99 {r['decision_ms']['p99']} ms, "
        f"longest {r['decision_ms']['max']} ms\n"
    )
    sys.stdout.flush()


def speed(run: str) -> list[dict]:
    send(f"{run}-warm", 100, 15)  # Java gets fast only after some work. This part is not in the results.
    steps = []
    for rate in RATES:
        step = send(f"{run}-s{rate}", rate, SECONDS)
        show(f"{rate} a second", step)
        steps.append(step)
        if step["decision_ms"]["p99"] > TOO_SLOW_MS or step["not_sent_in_time"]:
            break
    return steps


def failures(run: str) -> dict[str, dict]:
    results = {}
    for part, off_for in (("model-service", 15), ("decision-service", 5), ("redis", 5), ("kafka", 10)):
        killer = threading.Thread(target=stop_and_start, args=(part, off_for))
        killer.start()
        results[part] = {"off_for_seconds": off_for, **send(f"{run}-{part}", FAILURE_RATE, FAILURE_SECONDS)}
        killer.join()
        show(f"{part} killed", results[part])
        compose("up", "--detach", "--wait", "--no-build")
    return results


def stop_and_start(part: str, off_for: float) -> None:
    time.sleep(10)
    compose("kill", part)  # at once, with no time to finish its work
    time.sleep(off_for)
    compose("start", part)


def main() -> None:
    wanted = sys.argv[1] if len(sys.argv) > 1 else "all"
    run = f"load-{int(time.time())}"
    write_cards()
    results = json.loads(RESULTS.read_text()) if RESULTS.exists() else {}
    cpus, memory = subprocess.run(
        ["docker", "info", "--format", "{{.NCPU}} {{.MemTotal}}"], capture_output=True, text=True, check=True
    ).stdout.split()
    about = {
        "date": datetime.now(UTC).date().isoformat(),
        "machine": f"{MACHINE}, {cpus} processors and {int(memory) / 2**30:.0f} GB for Docker",
    }
    if wanted in ("all", "speed"):
        results["speed"] = {"command": "make load", **about, "steps": speed(run)}
    if wanted in ("all", "failures"):
        results["failures"] = {"command": "make load", **about, "stopped": failures(run)}
    RESULTS.write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    main()
