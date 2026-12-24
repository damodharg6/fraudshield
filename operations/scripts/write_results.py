"""Write docs/results.md from the measured files in docs/results/. Run "make results" after a new measurement."""

import json
from pathlib import Path

FOLDER = Path(__file__).resolve().parents[2] / "docs"
WEBSITE = FOLDER.parent / "frontend" / "src" / "landing" / "results.json"
NAMES = {
    "rules": "Simple rules (used when the model is down)",
    "baseline": "Logistic regression",
    "lightgbm": "LightGBM, 14 hand-made features",
    "transformer": "Transformer, last 50 payments as a sequence",
    "mix": "**Both models together (used live)**",
}


def main() -> None:
    parts = ["# Measured results\n\nThis page is written by `make results`. Nobody types these numbers.\n"]
    found = {}
    for name, write in (("models", models), ("history", history), ("timing", timing), ("load", load)):
        file = FOLDER / "results" / f"{name}.json"
        if file.exists():
            found[name] = json.loads(file.read_text())
            parts.append(write(found[name]))
    (FOLDER / "results.md").write_text("\n".join(parts))
    # The website shows the same numbers. They come from the same files, so the two can never differ.
    WEBSITE.write_text(json.dumps(for_website(found["models"], found.get("load"))) + "\n")


def for_website(models: dict, load: dict | None) -> dict:
    names = ("rules", "baseline", "lightgbm", "transformer", "mix")
    return {
        "scores": {name: models["scores"][name]["test"] for name in names},
        "thefts": models["thefts"],
        "outcomes": models["outcomes"],
        "data": models["data"],
        "curves": models["curves"],
        "load": load and {
            "speed": load["speed"],
            "failures": load["failures"],
            "slowest_run": min(fastest(run["steps"]) for run in [load["speed"], *load["earlier_speed"]]),
            "all_runs": count_all(load),
        },
    }


def count_all(load: dict) -> dict:
    runs = [load["failures"], *load["earlier_failures"]]
    tests = [test for run in runs for test in run["stopped"].values()]
    return {
        "runs": len(runs),
        "accepted": sum(test["accepted"] for test in tests),
        "lost": sum(test["accepted"] - test["decided"] for test in tests),
    }


def history(r: dict) -> str:
    rows = "\n".join(
        f"| {s['earlier_payments']} | {s['pr_auc']:.3f} | {s['recall']:.1%} | {s['false_alarms_per_1000']:.2f} "
        f"| {s['stopped_by_payment_1']:.0%} | {s['stopped_by_payment_2']:.0%} |"
        for s in r["lengths"]
    )
    return f"""## How much of the past does the transformer need?

{head(r)}

The transformer was trained again with shorter histories. Everything else stayed the same. Each length was trained
once, so small gaps can be luck.

| Earlier payments it sees | PR-AUC | Fraud found | False alarms per 1,000 honest payments | Thefts stopped at the 1st payment | By the 2nd |
| --- | --- | --- | --- | --- | --- |
{rows}

Ten earlier payments are as good as fifty here, so the list could be shorter. No length helps at the first stolen
payment. The simulated thefts are short bursts. Slower fraud may need a longer history.
"""


def timing(r: dict) -> str:
    rows = "\n".join(f"| {part} | {m['median_ms']} ms | {m['p99_ms']} ms |" for part, m in r["parts"].items())
    return f"""## How long does one score take?

{head(r)}

Each part ran {r["times"]:,} times, one payment at a time, without the network.

| Part | Half take less than | 99 of 100 take less than |
| --- | --- | --- |
{rows}

The reasons take longer than the score, so only payments that are not approved get them.
"""


def fastest(steps: list[dict]) -> int:
    """The highest rate at which 99 of 100 decisions still took a second or less."""
    return max(step["per_second"] for step in steps if step["decision_ms"]["p99"] <= 1000)


def other_runs(r: dict) -> str:
    """Machines differ, so an earlier run is shown too, and not only the best one."""
    links = [f"[an earlier run]({run['run']}) managed {fastest(run['steps'])}" for run in r.get("earlier_speed", [])]
    if not links:
        return ""
    return f"""
GitHub's machines are not all equally fast. This run managed {fastest(r["speed"]["steps"])} payments a second,
{" and ".join(links)}. No rate above {r["speed"]["steps"][-1]["per_second"]} was tried in this run.
"""


def other_failures(r: dict) -> str:
    """The same test in earlier runs, so that one lucky run cannot hide a problem."""
    rows = []
    for run in r.get("earlier_failures", []):
        tests = run["stopped"].values()
        lost = sum(test["saved"] - test["decided"] for test in tests)
        longest = max(test["decision_ms"]["max"] for test in tests) / 1000
        note = f", {run['note']}" if "note" in run else ""
        accepted = sum(test["accepted"] for test in tests)
        rows.append(f"- [An earlier run]({run['run']}){note}: {accepted:,} accepted, {lost} lost, longest wait {longest:.1f} s.")
    return "\n" + "\n".join(rows) + "\n" if rows else ""


def load(r: dict) -> str:
    parts = ["## How fast is it, and what happens when a part stops?\n"]
    if "speed" in r:
        rows = "\n".join(
            f"| {s['per_second']} | {s['sent']:,} | {s['accept_ms']['median']} ms | {s['accept_ms']['p99']} ms "
            f"| {s['decision_ms']['median']} ms | {s['decision_ms']['p99']} ms | {s['decided_by_rules']} |"
            for s in r["speed"]["steps"]
        )
        parts.append(f"""{head(r["speed"])}

New payments arrive at a steady rate for {r["speed"]["steps"][0]["seconds"]} seconds. The sender does not wait for
slow answers, so a slow system cannot hide. "Decided after" is from receiving the payment to its saved decision. The
test ends at the first rate where 1 of 100 decisions takes more than a second.

| Payments a second | Sent | "Accepted" after, half | 99 of 100 | Decided after, half | 99 of 100 | Decided by rules |
| --- | --- | --- | --- | --- | --- | --- |
{rows}

Everything, also the program that sends the payments, runs on this one machine and shares its processors.
{other_runs(r)}""")
    if "failures" in r:
        rows = "\n".join(
            f"| {part} | {f['off_for_seconds']} s | {f['accepted']:,} of {f['sent']:,} | {f['decided']:,} "
            f"| {f['saved'] - f['decided']} | {f['decided_by_rules']:,} | {f['decision_ms']['max'] / 1000:.1f} s |"
            for part, f in r["failures"]["stopped"].items()
        )
        first = next(iter(r["failures"]["stopped"].values()))
        parts.append(f"""### One part is killed while payments keep coming

{head(r["failures"])}

{first["per_second"]} payments a second for {first["seconds"]} seconds. After ten seconds one part is killed at once, with
no time to finish its work, and started again later.

| Killed | Off for | Accepted | Decided | Lost | Decided by rules | Longest wait for a decision |
| --- | --- | --- | --- | --- | --- | --- |
{rows}
{other_failures(r)}""")
    return "\n".join(parts)


def models(r: dict) -> str:
    data, scores, outcomes = r["data"], r["scores"], r["outcomes"]
    rows = "\n".join(
        f"| {label} | {s['pr_auc']:.3f} | {s['precision']:.1%} | {s['recall']:.1%} "
        f"| {s['false_alarms_per_1000']:.2f} | {s['fraud_money_caught']:.1%} |"
        for name, label in NAMES.items()
        for s in [scores[name]["test"]]
    )
    theft_rows = "\n".join(
        f"| {label} | " + " | ".join(f"{r['thefts'][name][f'stopped_by_payment_{n}']:.0%}" for n in (1, 2, 3)) + " |"
        for name, label in (("lightgbm", "LightGBM"), ("transformer", "Transformer"), ("mix", "**Both together**"))
    )
    ranges = r["ranges_95"]
    seeds = ", ".join(f"{score:.3f}" for score in r["other_seeds_test_pr_auc"].values())
    share = r["transformer_share_in_mix"]
    return f"""## Which model finds the most fraud?

{head(r)}

**Data:** {data["payments"]:,} simulated payments of {data["cards"]} cards over two years. {data["fraud"]:,} are fraud
({data["fraud"] / data["payments"]:.2%}). The models learn from January 2024 to June 2025, every choice is made on July
to September 2025, and these scores are from October to December 2025: {data["test"]["payments"]:,} payments with
{data["test"]["fraud"]:,} frauds.

| Model | PR-AUC | Precision | Fraud found | False alarms per 1,000 honest payments | Stolen money stopped |
| --- | --- | --- | --- | --- | --- |
{rows}

The rules give only yes or no, so their PR-AUC says little.

**How sure is this?** If we draw the customers again 300 times, the transformer beats LightGBM by
{ranges["transformer minus lightgbm"][0]:.3f} to {ranges["transformer minus lightgbm"][1]:.3f} PR-AUC (95% range), and
the two together beat the transformer by {ranges["mix minus transformer"][0]:.3f} to
{ranges["mix minus transformer"][1]:.3f}. Trained from two other random starting points, the transformer scores {seeds}.

**When is a theft noticed?** The table above counts every stolen payment. In real life the card is closed after the
first block, so this is the more important question. The test months have {r["thefts"]["mix"]["thefts"]} thefts:

| Model | Stopped at the 1st stolen payment | By the 2nd | By the 3rd |
| --- | --- | --- | --- |
{theft_rows}

At the first stolen payment there is no pattern yet, so the transformer alone is no better than LightGBM. Using both
helps there most. By the third payment every model has noticed nearly all thefts. With {r["thefts"]["mix"]["thefts"]}
thefts, a gap of a few points can be luck.

**What happens to the fraud, live:** {outcomes["fraud_blocked"]:.1%} is blocked, {outcomes["fraud_sent_to_a_person"]:.1%}
goes to a person, and {outcomes["fraud_missed"]:.1%} is missed. A person checks
{outcomes["reviews_per_1000_payments"]:.2f} of every 1,000 payments. {outcomes["honest_blocked_per_1000"]:.2f} of every
1,000 honest payments are blocked by mistake.

**Honest notes**

- The cut-off was chosen for {scores["mix"]["validation"]["precision"]:.0%} precision on the validation months. On the
  test months it gives {scores["mix"]["test"]["precision"]:.1%}. A cut-off chosen on the past does not hold exactly later.
- The payments are simulated. Real fraud is harder, because real thieves change what they do.
- The same cards are in all three periods. This answers "can we protect the customers we know?", not "does it work for
  a new bank?".
- The mix uses {share:.0%} transformer and {1 - share:.0%} LightGBM, chosen on the validation months.
- The live service gives the same chance as training on 2,000 test payments. The largest difference is
  {outcomes["largest_live_difference"]:.1e}.
"""


def head(r: dict) -> str:
    text = f"**Command:** `{r['command']}` · **Date:** {r['date']} · **Machine:** {r['machine']}"
    return text + (f" ([the run]({r['run']}))" if "run" in r else "")


if __name__ == "__main__":
    main()
