"""How long each part of one live score takes, without the network.

python -m fraud_model.timing
"""

import json
import platform
from collections.abc import Callable
from datetime import UTC, datetime
from time import perf_counter

import numpy as np

from fraud_model.live import LiveModel, Step
from fraud_model.train import MODEL, ROOT

TIMES = 1000
RESULT = ROOT / "docs" / "results" / "timing.json"


def main() -> None:
    model = LiveModel(MODEL)
    examples = json.loads((ROOT / "ai" / "tests" / "live_examples.json").read_text())
    questions = [(np.array(e["features"]), [Step(**step) for step in e["history"]]) for e in examples]

    def measure(part: Callable[[int], object]) -> dict[str, float]:
        took = []
        for turn in range(TIMES + 50):
            start = perf_counter()
            part(turn % len(questions))
            took.append(1000 * (perf_counter() - start))
        median, slow = np.percentile(took[50:], [50, 99])  # the first ones only warm up
        return {"median_ms": round(float(median), 2), "p99_ms": round(float(slow), 2)}

    result = {
        "command": "make timing",
        "date": datetime.now(UTC).date().isoformat(),
        "machine": f"{platform.system()} {platform.machine()}, one processor core",
        "times": TIMES,
        "parts": {
            "Transformer": measure(lambda i: model._transformer_chance(*questions[i])),
            "LightGBM": measure(lambda i: model.trees.predict(questions[i][0][None], num_threads=1)),
            "The reasons": measure(lambda i: model._reasons(questions[i][0])),
        },
    }
    RESULT.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result["parts"]))


if __name__ == "__main__":
    main()
