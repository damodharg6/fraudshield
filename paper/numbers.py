"""Write paper/numbers.tex from the measured files in docs/results/. "make results" runs it.

The paper has no number of ours typed by hand. A new measurement changes the paper with it.
"""

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESULTS = HERE.parent / "docs" / "results"
MODELS = {
    "rules": "Rules (fallback)",
    "baseline": "Logistic regression",
    "lightgbm": "LightGBM, 14 features",
    "transformer": "Transformer, 50 payments",
    "mix": r"\textbf{Combination (deployed)}",
}
PARTS = {
    "model-service": "Model service",
    "decision-service": "Decision service",
    "redis": "Cache (Redis)",
    "kafka": "Broker (Kafka)",
}


def read(name: str) -> dict:
    return json.loads((RESULTS / f"{name}.json").read_text())


def percent(value: float, digits: int = 1) -> str:
    return f"{100 * value:.{digits}f}\\%"


def scientific(value: float) -> str:
    digits, power = f"{value:.1e}".split("e")
    return rf"${digits}\times10^{{{int(power)}}}$"


def main() -> None:
    models, timing, load, history = (read(name) for name in ("models", "timing", "load", "history"))
    macros = {
        **about_data(models["data"]),
        **about_models(models),
        **about_history(history["lengths"]),
        **about_timing(timing["parts"]),
        **about_load(load),
    }
    lines = ["% Written by numbers.py from the measured files. Do not edit."]
    lines += [rf"\newcommand{{\{name}}}{{{value}}}" for name, value in macros.items()]
    (HERE / "numbers.tex").write_text("\n".join(lines) + "\n")
    write_curves(models["curves"])
    write_history(history["lengths"])


def about_data(data: dict) -> dict[str, str]:
    macros = {
        "Payments": f"{data['payments']:,}",
        "Cards": f"{data['cards']:,}",
        "Fraud": f"{data['fraud']:,}",
        "FraudShare": percent(data["fraud"] / data["payments"], 2),
    }
    for name in ("train", "validation", "test"):
        macros[f"{name.title()}Payments"] = f"{data[name]['payments']:,}"
        macros[f"{name.title()}Fraud"] = f"{data[name]['fraud']:,}"
    return macros


def about_models(r: dict) -> dict[str, str]:
    test = {name: scores["test"] for name, scores in r["scores"].items()}
    ranges, thefts, outcomes, rules = r["ranges_95"], r["thefts"], r["outcomes"], test["rules"]
    share = r["transformer_share_in_mix"]
    honest = r["data"]["test"]["payments"] - r["data"]["test"]["fraud"]
    chosen_by_rules = rules["recall"] * r["data"]["test"]["fraud"] + rules["false_alarms_per_1000"] * honest / 1000
    reviews_by_rules = 1000 * chosen_by_rules / r["data"]["test"]["payments"]

    def interval(name: str) -> str:
        return f"{ranges[name][0]:.3f} to {ranges[name][1]:.3f}"

    rows = [
        f"{label} & {'--' if name == 'rules' else format(s['pr_auc'], '.3f')} & {percent(s['precision'])} "
        f"& {percent(s['recall'])} & {s['false_alarms_per_1000']:.2f} & {percent(s['fraud_money_caught'])} \\\\"
        for name, label in MODELS.items()
        for s in [test[name]]
    ]
    theft_rows = [
        f"{label} & " + " & ".join(percent(thefts[name][f"stopped_by_payment_{n}"]) for n in (1, 2, 3)) + r" \\"
        for name, label in (("lightgbm", "LightGBM"), ("transformer", "Transformer"), ("mix", r"\textbf{Combination}"))
    ]
    return {
        "ModelRows": "%\n" + "\n".join(rows) + "%\n",
        "TheftRows": "%\n" + "\n".join(theft_rows) + "%\n",
        "Thefts": str(thefts["mix"]["thefts"]),
        "MixFound": percent(test["mix"]["recall"]),
        "MixPrecision": percent(test["mix"]["precision"]),
        "MixAlarms": f"{test['mix']['false_alarms_per_1000']:.2f}",
        "MixFirst": percent(thefts["mix"]["stopped_by_payment_1"]),
        "OneFirst": percent(thefts["transformer"]["stopped_by_payment_1"]),
        "TreesFirst": percent(thefts["lightgbm"]["stopped_by_payment_1"]),
        "TransformerShare": f"{share:.1f}",
        "TreesShare": f"{1 - share:.1f}",
        "TreesSharePercent": f"{100 * (1 - share):.0f}\\%",
        "GainTransformer": interval("transformer minus lightgbm"),
        "GainMix": interval("mix minus transformer"),
        "OtherSeeds": " and ".join(f"{score:.3f}" for score in r["other_seeds_test_pr_auc"].values()),
        "RulesPrecision": percent(rules["precision"]),
        "RulesHonest": percent(1 - rules["precision"]),
        "RulesFound": percent(rules["recall"]),
        "RulesAlarms": f"{rules['false_alarms_per_1000']:.1f}",
        "RulesReviews": f"{reviews_by_rules:.1f}",
        "RulesReviewsTimes": f"{reviews_by_rules / outcomes['reviews_per_1000_payments']:.0f}",
        "RulesAlarmsTimes": f"{rules['false_alarms_per_1000'] / test['mix']['false_alarms_per_1000']:.0f}",
        "Reviews": f"{outcomes['reviews_per_1000_payments']:.2f}",
        "SentToPerson": percent(outcomes["fraud_sent_to_a_person"]),
        "Missed": percent(outcomes["fraud_missed"]),
        "LiveDifference": scientific(outcomes["largest_live_difference"]),
    }


def about_history(lengths: list[dict]) -> dict[str, str]:
    by_length = {row["earlier_payments"]: row for row in lengths}
    words = {0: "None", 5: "Five", 10: "Ten", 20: "Twenty", 50: "Fifty"}
    macros = {}
    for length, word in words.items():
        row = by_length[length]
        macros[f"Past{word}Auc"] = f"{row['pr_auc']:.3f}"
        macros[f"Past{word}Found"] = percent(row["recall"])
    first = [row["stopped_by_payment_1"] for row in lengths]
    return {**macros, "PastFirstLow": percent(min(first)), "PastFirstHigh": percent(max(first))}


def about_timing(parts: dict) -> dict[str, str]:
    names = {"Transformer": "Transformer", "LightGBM": "Trees", "The reasons": "Reasons"}
    return {f"Time{short}": f"{parts[name]['median_ms']:.2f}" for name, short in names.items()}


def about_load(r: dict) -> dict[str, str]:
    def fastest(steps: list[dict]) -> dict:
        return [step for step in steps if step["decision_ms"]["p99"] <= 1000][-1]

    best = fastest(r["speed"]["steps"])
    speeds = sorted([best["per_second"], *(fastest(run["steps"])["per_second"] for run in r["earlier_speed"])])
    speed_rows = [
        f"{s['per_second']} & {s['sent']:,} & {s['accept_ms']['median']} & {s['accept_ms']['p99']} "
        f"& {s['decision_ms']['median']} & {s['decision_ms']['p99']:,} \\\\"
        for s in r["speed"]["steps"]
    ]
    stopped = r["failures"]["stopped"]
    failure_rows = [
        f"{PARTS[part]} & {f['off_for_seconds']} & {f['accepted']:,} & {f['accepted'] - f['decided']} "
        f"& {f['decided_by_rules']:,} & {f['decision_ms']['max'] / 1000:.1f} \\\\"
        for part, f in stopped.items()
    ]
    runs = [stopped, *(run["stopped"] for run in r["earlier_failures"])]
    accepted = sum(f["accepted"] for run in runs for f in run.values())
    lost = sum(f["accepted"] - f["decided"] for run in runs for f in run.values())
    return {
        "SpeedRows": "%\n" + "\n".join(speed_rows) + "%\n",
        "FailureRows": "%\n" + "\n".join(failure_rows) + "%\n",
        "BestSpeed": str(best["per_second"]),
        "BestSpeedMedian": f"{best['decision_ms']['median']:.0f}",
        "BestSpeedSlow": f"{best['decision_ms']['p99']:.0f}",
        "SlowestRun": str(speeds[0]),
        "FastestRun": str(speeds[-1]),
        "SpeedRuns": {2: "two", 3: "three"}.get(len(speeds), str(len(speeds))),
        "FailureRuns": {2: "two", 3: "three"}.get(len(runs), str(len(runs))),
        "FailureTests": str(4 * len(runs)),
        "FailureAccepted": f"{accepted:,}",
        "FailureLost": str(lost),
        "FailureRate": str(next(iter(stopped.values()))["per_second"]),
        "FailureSeconds": str(next(iter(stopped.values()))["seconds"]),
        "ModelOffRules": f"{stopped['model-service']['decided_by_rules']:,}",
        "ModelOffWait": f"{stopped['model-service']['decision_ms']['max'] / 1000:.1f}",
        "KafkaOffWait": f"{stopped['kafka']['decision_ms']['max'] / 1000:.0f}",
    }


def write_curves(curves: dict) -> None:
    names = ("recall", "baseline", "lightgbm", "transformer", "mix")
    rows = zip(*(curves[name] for name in names), strict=True)
    (HERE / "curves.dat").write_text(" ".join(names) + "\n" + "".join(" ".join(map(str, r)) + "\n" for r in rows))


def write_history(lengths: list[dict]) -> None:
    rows = "".join(
        f"{place} {row['earlier_payments']} {100 * row['recall']:.1f} {100 * row['stopped_by_payment_1']:.1f}\n"
        for place, row in enumerate(lengths)
    )
    (HERE / "history.dat").write_text("place length found first\n" + rows)


if __name__ == "__main__":
    main()
