# Measured results

This page is written by `make results`. Nobody types these numbers.

## Which model finds the most fraud?

**Command:** `make data train export` · **Date:** 2026-12-22 · **Machine:** Apple M2, 16 GB, macOS 26.7.3

**Data:** 1,785,466 simulated payments of 999 cards over two years. 9,376 are fraud
(0.53%). The models learn from January 2024 to June 2025, every choice is made on July
to September 2025, and these scores are from October to December 2025: 269,100 payments with
1,190 frauds.

| Model | PR-AUC | Precision | Fraud found | False alarms per 1,000 honest payments | Stolen money stopped |
| --- | --- | --- | --- | --- | --- |
| Simple rules (used when the model is down) | 0.058 | 7.7% | 74.3% | 39.54 | 95.7% |
| Logistic regression | 0.624 | 86.3% | 44.4% | 0.31 | 60.4% |
| LightGBM, 14 hand-made features | 0.945 | 85.8% | 88.7% | 0.65 | 90.3% |
| Transformer, last 50 payments as a sequence | 0.970 | 86.8% | 94.0% | 0.63 | 94.9% |
| **Both models together (used live)** | 0.977 | 86.9% | 95.0% | 0.64 | 96.2% |

The rules give only yes or no, so their PR-AUC says little.

**How sure is this?** If we draw the customers again 300 times, the transformer beats LightGBM by
0.017 to 0.036 PR-AUC (95% range), and
the two together beat the transformer by 0.004 to
0.009. Trained from two other random starting points, the transformer scores 0.967, 0.969.

**When is a theft noticed?** The table above counts every stolen payment. In real life the card is closed after the
first block, so this is the more important question. The test months have 125 thefts:

| Model | Stopped at the 1st stolen payment | By the 2nd | By the 3rd |
| --- | --- | --- | --- |
| LightGBM | 67% | 90% | 99% |
| Transformer | 67% | 94% | 97% |
| **Both together** | 74% | 94% | 98% |

At the first stolen payment there is no pattern yet, so the transformer alone is no better than LightGBM. Using both
helps there most. By the third payment every model has noticed nearly all thefts. With 125
thefts, a gap of a few points can be luck.

**What happens to the fraud, live:** 95.0% is blocked, 2.4%
goes to a person, and 2.5% is missed. A person checks
0.95 of every 1,000 payments. 0.64 of every
1,000 honest payments are blocked by mistake.

**Honest notes**

- The cut-off was chosen for 90% precision on the validation months. On the
  test months it gives 86.9%. A cut-off chosen on the past does not hold exactly later.
- The payments are simulated. Real fraud is harder, because real thieves change what they do.
- The same cards are in all three periods. This answers "can we protect the customers we know?", not "does it work for
  a new bank?".
- The mix uses 70% transformer and 30% LightGBM, chosen on the validation months.
- The live service gives the same chance as training on 2,000 test payments. The largest difference is
  5.7e-07.

## How long does one score take?

**Command:** `make timing` · **Date:** 2026-12-22 · **Machine:** Darwin arm64, one processor core

Each part ran 1,000 times, one payment at a time, without the network.

| Part | Half take less than | 99 of 100 take less than |
| --- | --- | --- |
| Transformer | 0.35 ms | 0.47 ms |
| LightGBM | 0.05 ms | 0.08 ms |
| The reasons | 2.19 ms | 2.85 ms |

The reasons take longer than the score, so only payments that are not approved get them.

## How fast is it, and what happens when a part stops?

**Command:** `make load` · **Date:** 2026-12-22 · **Machine:** GitHub Actions, 4 processors and 16 GB for Docker ([the run](https://github.com/damodharg6/fraudshield/actions/runs/51106255537))

New payments arrive at a steady rate for 20 seconds. The sender does not wait for
slow answers, so a slow system cannot hide. "Decided after" is from receiving the payment to its saved decision. The
test ends at the first rate where 1 of 100 decisions takes more than a second.

| Payments a second | Sent | "Accepted" after, half | 99 of 100 | Decided after, half | 99 of 100 | Decided by rules |
| --- | --- | --- | --- | --- | --- | --- |
| 50 | 1,001 | 2.3 ms | 12.4 ms | 6.7 ms | 16.7 ms | 0 |
| 100 | 2,000 | 1.9 ms | 62.0 ms | 5.8 ms | 74.2 ms | 0 |
| 200 | 4,001 | 1.7 ms | 9.4 ms | 5.6 ms | 38.6 ms | 0 |
| 300 | 6,001 | 1.4 ms | 63.6 ms | 5.4 ms | 378.4 ms | 0 |
| 400 | 8,001 | 1.8 ms | 65.3 ms | 10.2 ms | 233.6 ms | 0 |
| 500 | 10,001 | 2.5 ms | 80.7 ms | 77.7 ms | 1976.8 ms | 0 |

Everything, also the program that sends the payments, runs on this one machine and shares its processors.

GitHub's machines are not all equally fast. This run managed 400 payments a second,
[another run](https://github.com/damodharg6/fraudshield/actions/runs/51103362109) managed 600.

### One part is killed while payments keep coming

**Command:** `make load` · **Date:** 2026-12-22 · **Machine:** GitHub Actions, 4 processors and 16 GB for Docker ([the run](https://github.com/damodharg6/fraudshield/actions/runs/51106255537))

50 payments a second for 40 seconds. After ten seconds one part is killed at once, with
no time to finish its work, and started again later.

| Killed | Off for | Accepted | Decided | Lost | Decided by rules | Longest wait for a decision |
| --- | --- | --- | --- | --- | --- | --- |
| model-service | 15 s | 2,001 of 2,001 | 2,001 | 0 | 1,060 | 0.4 s |
| decision-service | 5 s | 2,001 of 2,001 | 2,001 | 0 | 0 | 11.6 s |
| redis | 5 s | 2,000 of 2,000 | 2,000 | 0 | 0 | 5.6 s |
| kafka | 10 s | 2,001 of 2,001 | 2,001 | 0 | 0 | 26.8 s |
