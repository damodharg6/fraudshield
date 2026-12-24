"""Make simulated payments with the Sparkov generator (MIT licence) and save them as one file.

We use Sparkov's customers, merchants and spending profiles, and replace how it draws payments, because:

1. It sets a random seed for its customers but not for its payments, so every run is different. Here each
   piece of work gets its own fixed seed, so the same command always makes the same data.
2. It picks the date and the category of a payment from the same random number. Each category then happens
   only in one part of the year, so a model tested on later months meets categories it has never seen.
3. It removes the owner's own payments on the days of a fraud. In real life the owner keeps paying.

See docs/adr/0003-fix-the-simulated-data.md.

    python -m fraud_model.generate
"""

import argparse
import json
import multiprocessing
import os
import random
import subprocess
import sys
import tempfile
import time
from datetime import UTC, datetime
from datetime import time as clock_time
from pathlib import Path
from typing import Any

import numpy as np
import polars as pl

REPOSITORY = "https://github.com/namebrandon/Sparkov_Data_Generation.git"
COMMIT = "b5eb45c89d36f2aa4ef16044a42945bed8b96d93"
ROOT = Path(__file__).resolve().parents[3]
GENERATOR = Path(os.environ.get("SPARKOV_FOLDER", ROOT / "ai" / "data" / "sparkov"))
OUTPUT = ROOT / "ai" / "data" / "payments.parquet"
CUSTOMERS_PER_PIECE = 100
RUPEES_PER_DOLLAR = 90  # Sparkov makes US dollars. One fixed rate, so the data never changes.
Piece = tuple[Path, str, Path, datetime, datetime, Path, int, int, int]


def get_generator() -> None:
    if not GENERATOR.exists():
        subprocess.run(["git", "clone", "--quiet", REPOSITORY, str(GENERATOR)], check=True)  # noqa: S603, S607
    subprocess.run(["git", "-C", str(GENERATOR), "checkout", "--quiet", COMMIT], check=True)  # noqa: S603, S607


def set_seed(seed: int) -> None:
    from faker import Faker

    random.seed(seed)
    np.random.seed(seed)
    Faker.seed(seed)


def enter_generator() -> None:
    """Sparkov reads its files with relative paths and uses the computer's own time zone."""
    os.environ["TZ"] = "UTC"
    time.tzset()
    os.chdir(GENERATOR)
    sys.path.insert(0, str(GENERATOR))


def sample_payments(self: Any, is_fraud: int) -> tuple[list[list[str]], bool, int, list[str]]:
    """Replaces Profile.sample_from. Date, category, time of day and amount are drawn separately."""
    per_day = self.profile["avg_transactions_per_day"]
    count = (self.end - self.start).days * np.random.randint(per_day["min"], per_day["max"] + 1)
    payments = []
    for day, category, part_of_day in zip(
        draw(self.proportions["date_prop"], count),
        draw(self.proportions["categories_wt"], count),
        draw(self.proportions["shopping_time"], count),
        strict=True,
    ):
        amount = np.random.gamma(**self.amt_specs[category])
        if amount < 1:
            amount = np.random.uniform(1, 10)  # Sparkov's own rule for very small amounts
        hour, minute, second = self.sample_time(part_of_day, is_fraud)
        at = datetime.combine(day, clock_time(hour, minute, second), tzinfo=UTC)
        payments.append(
            [
                self.fake.md5(raw_output=False),
                day.strftime("%Y-%m-%d"),
                f"{hour:02}:{minute:02}:{second:02}",
                str(int(at.timestamp())),
                category,
                f"{amount:.2f}",
                str(is_fraud),
            ]
        )
    travelling = False
    days_without_owner: list[str] = []
    return payments, travelling, self.profile["travel_max_dist"], days_without_owner


def draw(chances: dict[float, Any], count: int) -> list[Any]:
    """Sparkov keeps a list of choices as {running total of chances: choice}."""
    limits = np.array(sorted(chances))
    places = np.searchsorted(limits, np.random.random(count)).clip(max=len(limits) - 1)
    return [chances[limits[place]] for place in places]


def make_piece(piece: Piece) -> None:
    customers, profile, folder, start, end, output, first, last, seed = piece
    enter_generator()
    from datagen_transaction import main
    from profile_weights import Profile

    Profile.sample_from = sample_payments

    set_seed(seed)
    main(customers, folder / profile, start, end, output, first, last)


def generate(customers: int, start: datetime, end: datetime, seed: int, work: Path) -> None:
    profiles = Path("profiles")
    customer_file = work / "customers.csv"
    enter_generator()
    from datagen_customer import main as make_customers

    set_seed(seed)
    printed = sys.stdout
    make_customers(customers, seed, profiles / "main_config.json", str(customer_file))
    sys.stdout = printed

    names = list(json.loads((GENERATOR / profiles / "main_config.json").read_text()))
    pieces: list[Piece] = []
    for name in names:
        for first in range(0, customers, CUSTOMERS_PER_PIECE):
            last = min(first + CUSTOMERS_PER_PIECE, customers) - 1
            number = len(pieces)
            output = work / f"piece-{number:04}.psv"
            pieces.append((customer_file, name, profiles, start, end, output, first, last, seed + 1 + number))
    # Spawn, so each worker starts clean and no random state is shared.
    with multiprocessing.get_context("spawn").Pool(min(6, os.cpu_count() or 1)) as pool:
        for done, _ in enumerate(pool.imap_unordered(make_piece, pieces), 1):
            sys.stderr.write(f"\r{done} of {len(pieces)} pieces")
    sys.stderr.write("\n")


def combine(work: Path, output: Path) -> pl.DataFrame:
    """Keep only what a payment company has at decision time. Names and addresses are dropped."""
    # Read everything as text first. A piece with no payments would otherwise get the wrong types.
    text = pl.String
    raw = pl.concat(
        pl.read_csv(path, separator="|", quote_char=None, infer_schema=False)
        for path in sorted(work.glob("piece-*.psv"))
    )
    cards = raw.select("cc_num").unique().sort("cc_num").with_row_index("number", offset=1)
    payments = (
        raw.join(cards, on="cc_num")
        .select(
            payment_id="trans_num",
            card_id=pl.format("card-{}", pl.col("number").cast(text).str.zfill(4)),
            paid_at_ms=pl.col("unix_time").cast(pl.Int64) * 1000,
            # Money is whole paise. Rounding first avoids 10.29 * 100 = 1028.99.
            amount_paise=(pl.col("amt").cast(pl.Float64) * 100).round(0).cast(pl.Int64) * RUPEES_PER_DOLLAR,
            category="category",
            merchant=pl.col("merchant").str.strip_prefix("fraud_"),
            home_lat=pl.col("lat").cast(pl.Float64),
            home_long=pl.col("long").cast(pl.Float64),
            merchant_lat=pl.col("merch_lat").cast(pl.Float64),
            merchant_long=pl.col("merch_long").cast(pl.Float64),
            is_fraud=pl.col("is_fraud") == "1",
        )
        .sort("paid_at_ms", "payment_id")
    )
    output.parent.mkdir(parents=True, exist_ok=True)
    payments.write_parquet(output)
    return payments


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--customers", type=int, default=1000)
    parser.add_argument("--start", type=datetime.fromisoformat, default=datetime(2024, 1, 1))
    parser.add_argument("--end", type=datetime.fromisoformat, default=datetime(2025, 12, 31))
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    options = parser.parse_args()
    output = options.output.resolve()

    get_generator()
    with tempfile.TemporaryDirectory(dir=ROOT / "ai" / "data") as name:
        work = Path(name)
        generate(options.customers, options.start, options.end, options.seed, work)
        payments = combine(work, output)
    fraud = int(payments["is_fraud"].sum())
    sys.stdout.write(
        f"{len(payments):,} payments, {payments['card_id'].n_unique():,} cards, "
        f"{fraud:,} fraud ({fraud / len(payments):.3%})\n"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
