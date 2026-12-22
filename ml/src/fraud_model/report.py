"""Collect the measured numbers of the models in docs/results/models.json. No number is typed by hand.

python -m fraud_model.report
"""

import json
import platform
import subprocess
from datetime import UTC, datetime

import numpy as np
from sklearn.metrics import precision_recall_curve

from fraud_model.scores import by_theft
from fraud_model.train import ROOT, WORK, Data

OUTPUT = ROOT / "docs" / "results" / "models.json"
MODELS = ("rules", "baseline", "lightgbm", "transformer", "mix")
CURVE_POINTS = 60


def main() -> int:
    data = Data()
    parts = {"train": data.train, "validation": data.validation, "test": data.test}
    recall = np.linspace(0, 1, CURVE_POINTS)
    curves = {}
    for name in ("baseline", "lightgbm", "transformer", "mix"):
        chance = np.load(WORK / f"{name}-chance.npy")[data.test]
        precision, reached, _ = precision_recall_curve(data.labels[data.test], chance)
        curves[name] = [round(float(p), 4) for p in np.interp(recall, reached[::-1], precision[::-1])]
    stolen = data.test & data.labels
    thefts = {}
    for name in ("lightgbm", "transformer", "mix"):
        chance = np.load(WORK / f"{name}-chance.npy")[stolen]
        cutoff = json.loads((WORK / f"{name}-scores.json").read_text())["test"]["cutoff"]
        thefts[name] = by_theft(data.payments.card[stolen], data.payments.paid_at_ms[stolen], chance, cutoff)
    result = {
        **about("make data train export"),
        "data": {
            "payments": len(data.payments),
            "cards": int(data.payments.card.max()),
            "fraud": int(data.labels.sum()),
            **{
                name: {"payments": int(rows.sum()), "fraud": int(data.labels[rows].sum())}
                for name, rows in parts.items()
            },
        },
        "scores": {name: read(f"{name}-scores") for name in MODELS},
        "transformer_share_in_mix": read("mix-share"),
        "other_seeds_test_pr_auc": read("seeds"),
        "ranges_95": read("certainty"),
        "outcomes": read("outcomes"),
        "thefts": thefts,
        "curves": {"recall": [round(float(r), 4) for r in recall], **curves},
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(result, indent=1) + "\n")
    return 0


def about(command: str) -> dict[str, str]:
    """How, when and where a number was measured."""
    return {"command": command, "date": datetime.now(UTC).date().isoformat(), "machine": machine()}


def read(name: str) -> object:
    return json.loads((WORK / f"{name}.json").read_text())


def machine() -> str:
    if platform.system() != "Darwin":
        return f"{platform.system()} {platform.machine()}"

    def ask(key: str) -> str:
        command = ["/usr/sbin/sysctl", "-n", key]
        return subprocess.run(command, capture_output=True, text=True, check=True).stdout  # noqa: S603

    memory = int(ask("hw.memsize")) // 1024**3
    return f"{ask('machdep.cpu.brand_string').strip()}, {memory} GB, macOS {platform.mac_ver()[0]}"


if __name__ == "__main__":
    raise SystemExit(main())
