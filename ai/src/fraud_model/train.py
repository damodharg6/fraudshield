"""Train and compare the models, one step at a time:

    python -m fraud_model.train rules        (then baseline, lightgbm, transformer, mix, seeds, certainty)

"make train" runs all of them. Each step is a program of its own, because LightGBM and PyTorch crash on a
Mac when one process uses both.

Every choice (cut-off, number of trees, best epoch, mix of models) uses validation months only. The test
months are scored once, at the end of each step.
"""

import argparse
import json
import sys
import time
from collections.abc import Callable
from pathlib import Path

import numpy as np
import polars as pl

from fraud_model.features import Payments, build_features, to_payments
from fraud_model.schema import CATEGORIES, FEATURES, HISTORY, MONEY_UNIT, Floats, Mask, mix_chances
from fraud_model.scores import by_theft, choose_cutoff, measure
from fraud_model.split import split_by_time

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / "ai" / "data" / "payments.parquet"
WORK = ROOT / "ai" / "data" / "models"
MODEL = ROOT / "ai" / "model"  # what the live service reads
SEED = 42
PRECISION = 0.90  # of 10 payments we stop, at least 9 should be fraud


class Data:
    def __init__(self) -> None:
        self.payments: Payments = to_payments(pl.read_parquet(DATA))
        self.features = build_features(self.payments)
        self.labels = self.payments.is_fraud
        self.train, self.validation, self.test = split_by_time(self.payments.paid_at_ms)


def say(message: str) -> None:
    sys.stdout.write(f"{time.strftime('%H:%M:%S')} {message}\n")
    sys.stdout.flush()


def save(name: str, data: Data, chance: Floats) -> None:
    """Keep the chances for later comparison, and report the scores."""
    WORK.mkdir(parents=True, exist_ok=True)
    np.save(WORK / f"{name}-chance.npy", chance)
    report(name, data, chance)


def report(name: str, data: Data, chance: Floats) -> dict[str, dict[str, float]]:
    amount = data.payments.amount_paise
    cutoff = choose_cutoff(data.labels[data.validation], chance[data.validation], PRECISION)
    result = {
        part: measure(data.labels[rows], chance[rows], amount[rows], cutoff).as_dict()
        for part, rows in (("validation", data.validation), ("test", data.test))
    }
    (WORK / f"{name}-scores.json").write_text(json.dumps(result, indent=2) + "\n")
    say(f"{name}: {json.dumps(result)}")
    return result


def rules(data: Data) -> None:
    """The simple rules that take over when the model is down. FallbackRules.java has the same ones."""
    column = {name: data.features[:, index] for index, name in enumerate(FEATURES)}
    night = (column["hour_utc"] >= 22) | (column["hour_utc"] < 4)
    large = column["amount_to_mean"] >= 4
    risky = (large & (column["amount_paise"] >= 18_000_00)) | (night & (column["amount_paise"] >= 13_500_00))
    amount = data.payments.amount_paise
    result = {
        part: measure(data.labels[rows], risky[rows].astype(np.float64), amount[rows], 0.5).as_dict()
        for part, rows in (("validation", data.validation), ("test", data.test))
    }
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "rules-scores.json").write_text(json.dumps(result, indent=2) + "\n")
    say(f"rules: {json.dumps(result)}")


def baseline(data: Data) -> None:
    """Logistic regression: one weight per feature. A better model must beat it."""
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    table = _for_linear_model(data.features)
    model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=300))
    model.fit(table[data.train], data.labels[data.train])
    save("baseline", data, model.predict_proba(table)[:, 1])


def _for_linear_model(features: Floats) -> Floats:
    """Logarithms for long-tailed values, and one yes/no column for each category and for night."""
    column = {name: features[:, index] for index, name in enumerate(FEATURES)}
    long_tailed = [name for name in FEATURES if name not in ("category", "hour_utc", "weekday")]
    unit = {name: MONEY_UNIT if name.endswith("_paise") else 1 for name in long_tailed}
    parts = [np.log1p(np.maximum(column[name], 0) / unit[name]) for name in long_tailed]
    parts += [column["category"] == code for code in range(len(CATEGORIES))]
    parts.append((column["hour_utc"] >= 22) | (column["hour_utc"] < 4))
    return np.column_stack([np.asarray(part, dtype=np.float64) for part in parts])


def lightgbm(data: Data) -> None:
    """Many small decision trees. Each new tree corrects the mistakes of the ones before it."""
    import lightgbm as lgb

    settings = {
        "objective": "binary",
        "metric": "average_precision",
        "learning_rate": 0.05,
        "num_leaves": 31,
        "min_data_in_leaf": 200,
        "feature_fraction": 0.8,
        "bagging_fraction": 0.8,
        "bagging_freq": 1,
        "seed": SEED,
        "deterministic": True,
        "force_col_wise": True,
        "num_threads": 4,
        "verbosity": -1,
    }

    def table(rows: Mask) -> lgb.Dataset:
        return lgb.Dataset(
            data.features[rows],
            data.labels[rows],
            feature_name=list(FEATURES),
            categorical_feature=["category"],
        )

    model = lgb.train(
        settings,
        table(data.train),
        num_boost_round=1500,
        valid_sets=[table(data.validation)],
        callbacks=[lgb.early_stopping(75), lgb.log_evaluation(100)],
    )
    WORK.mkdir(parents=True, exist_ok=True)
    model.save_model(WORK / "lightgbm.txt", num_iteration=model.best_iteration)
    say(f"trees: {model.best_iteration}")
    gain = model.feature_importance("gain")
    top = sorted(zip(gain, FEATURES, strict=True), reverse=True)
    say("importance: " + ", ".join(f"{name} {value / gain.sum():.0%}" for value, name in top[:8]))
    save("lightgbm", data, np.asarray(model.predict(data.features)))


def transformer(data: Data) -> None:
    save("transformer", data, _train_transformer(data, SEED, "transformer.pt"))


def _train_transformer(data: Data, seed: int, file: str, history: int = HISTORY) -> Floats:
    from fraud_model.train_transformer import train_and_score

    parts = (data.train, data.validation, data.test)
    return train_and_score(data.payments, data.features, *parts, say, WORK / file, seed, history)


def mix(data: Data) -> None:
    """Does a mix of both models beat each one? The share of each is chosen on validation months."""
    from sklearn.metrics import average_precision_score

    trees, sequence = (np.load(WORK / f"{name}-chance.npy") for name in ("lightgbm", "transformer"))
    rows = data.validation

    def score(share: float) -> float:
        chance = mix_chances(trees[rows], sequence[rows], share)
        return float(average_precision_score(data.labels[rows], chance))

    share = max((step / 10 for step in range(11)), key=score)
    say(f"best share of the transformer on validation: {share}")
    (WORK / "mix-share.json").write_text(json.dumps(share) + "\n")
    save("mix", data, np.where(rows | data.test, mix_chances(trees, sequence, share), 0.0))


def seeds(data: Data) -> None:
    """Was the transformer only lucky? Train it again from other random starting points."""
    from sklearn.metrics import average_precision_score

    result = {}
    for seed in (1, 2):
        chance = _train_transformer(data, seed, f"transformer-seed-{seed}.pt")
        score = average_precision_score(data.labels[data.test], chance[data.test])
        result[str(seed)] = round(float(score), 4)
    (WORK / "seeds.json").write_text(json.dumps(result) + "\n")
    say(f"other seeds, test PR-AUC: {result}")


def history(data: Data) -> None:
    """How much of the card's past does the transformer need? Train it again with shorter histories.

    Not part of "make train", because the live model does not need it. Run it with "make history".
    """
    from fraud_model.report import OUTPUT, about

    stolen = data.test & data.labels
    card, paid_at_ms = data.payments.card[stolen], data.payments.paid_at_ms[stolen]
    results = []
    for length in (0, 5, 10, 20, HISTORY):
        if length == HISTORY:  # the live model, already trained with the same seed
            chance = np.load(WORK / "transformer-chance.npy")
        else:
            chance = _train_transformer(data, SEED, f"transformer-history-{length}.pt", length)
        scores = report(f"transformer-history-{length}", data, chance)["test"]
        thefts = by_theft(card, paid_at_ms, chance[stolen], scores["cutoff"])
        results.append({"earlier_payments": length, **scores, **thefts})
    file = OUTPUT.with_name("history.json")
    file.write_text(json.dumps({**about("make history"), "lengths": results}, indent=1) + "\n")


def certainty(data: Data) -> None:
    """How much could the scores move with other customers? Draw the cards again, with repeats, 300 times.

    Whole cards are drawn, not single payments, because the payments of one card belong together.
    """
    from sklearn.metrics import average_precision_score

    rows = data.test
    labels, card = data.labels[rows], data.payments.card[rows]
    chances = {n: np.load(WORK / f"{n}-chance.npy")[rows] for n in ("lightgbm", "transformer", "mix")}
    random = np.random.default_rng(SEED)
    cards = int(data.payments.card.max()) + 1
    drawn: dict[str, list[float]] = {name: [] for name in chances}
    for _ in range(300):
        weight = np.bincount(random.integers(1, cards, cards - 1), minlength=cards)[card]
        for name, chance in chances.items():
            drawn[name].append(float(average_precision_score(labels, chance, sample_weight=weight)))
    values = {name: np.array(scores) for name, scores in drawn.items()}
    values["transformer minus lightgbm"] = values["transformer"] - values["lightgbm"]
    values["mix minus transformer"] = values["mix"] - values["transformer"]
    result = {n: [round(float(x), 4) for x in np.percentile(v, [2.5, 97.5])] for n, v in values.items()}
    (WORK / "certainty.json").write_text(json.dumps(result, indent=2) + "\n")
    say(f"95% ranges: {result}")


STEPS: dict[str, Callable[[Data], None]] = {
    "rules": rules,
    "baseline": baseline,
    "lightgbm": lightgbm,
    "transformer": transformer,
    "mix": mix,
    "seeds": seeds,
    "certainty": certainty,
    "history": history,
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("step", choices=STEPS)
    step = parser.parse_args().step
    data = Data()
    say(f"{data.train.sum():,} train, {data.validation.sum():,} validation, {data.test.sum():,} test")
    started = time.perf_counter()
    STEPS[step](data)
    say(f"{step} took {time.perf_counter() - started:.0f} s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
