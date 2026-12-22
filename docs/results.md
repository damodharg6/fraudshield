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
  5.5e-07.

## How much of the past does the transformer need?

**Command:** `make history` · **Date:** 2026-12-22 · **Machine:** Apple M2, 16 GB, macOS 26.7.3

The transformer was trained again with shorter histories. Everything else stayed the same. Each length was trained
once, so small gaps can be luck.

| Earlier payments it sees | PR-AUC | Fraud found | False alarms per 1,000 honest payments | Thefts stopped at the 1st payment | By the 2nd |
| --- | --- | --- | --- | --- | --- |
| 0 | 0.857 | 69.9% | 0.42 | 66% | 87% |
| 5 | 0.960 | 91.8% | 0.55 | 62% | 90% |
| 10 | 0.971 | 94.0% | 0.58 | 65% | 93% |
| 20 | 0.972 | 94.1% | 0.59 | 66% | 91% |
| 50 | 0.970 | 94.0% | 0.63 | 67% | 94% |

Ten earlier payments are as good as fifty here, so the list could be shorter. No length helps at the first stolen
payment. The simulated thefts are short bursts. Slower fraud may need a longer history.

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

**Command:** `make load` · **Date:** 2026-12-22 · **Machine:** GitHub Actions, 4 processors and 15 GB for Docker ([the run](https://github.com/damodharg6/fraudshield/actions/runs/51118320805))

New payments arrive at a steady rate for 20 seconds. The sender does not wait for
slow answers, so a slow system cannot hide. "Decided after" is from receiving the payment to its saved decision. The
test ends at the first rate where 1 of 100 decisions takes more than a second.

| Payments a second | Sent | "Accepted" after, half | 99 of 100 | Decided after, half | 99 of 100 | Decided by rules |
| --- | --- | --- | --- | --- | --- | --- |
| 50 | 1,000 | 2.1 ms | 3.9 ms | 6.4 ms | 11.2 ms | 0 |
| 100 | 2,001 | 1.3 ms | 2.1 ms | 4.5 ms | 8.9 ms | 0 |
| 200 | 4,001 | 1.0 ms | 4.7 ms | 3.7 ms | 16.3 ms | 0 |
| 300 | 6,001 | 0.9 ms | 2.9 ms | 3.5 ms | 12.2 ms | 0 |
| 400 | 8,001 | 0.9 ms | 4.7 ms | 3.9 ms | 33.3 ms | 0 |
| 500 | 10,001 | 1.0 ms | 3.8 ms | 4.9 ms | 37.6 ms | 0 |
| 600 | 12,001 | 1.4 ms | 5.1 ms | 14.6 ms | 131.0 ms | 0 |

Everything, also the program that sends the payments, runs on this one machine and shares its processors.

GitHub's machines are not all equally fast. This run managed 600 payments a second,
[an earlier run](https://github.com/damodharg6/fraudshield/actions/runs/51106255537) managed 400 and [an earlier run](https://github.com/damodharg6/fraudshield/actions/runs/51103362109) managed 600. No rate above 600 was tried in this run.

### One part is killed while payments keep coming

**Command:** `make load` · **Date:** 2026-12-22 · **Machine:** GitHub Actions, 4 processors and 15 GB for Docker ([the run](https://github.com/damodharg6/fraudshield/actions/runs/51118320805))

50 payments a second for 40 seconds. After ten seconds one part is killed at once, with
no time to finish its work, and started again later.

| Killed | Off for | Accepted | Decided | Lost | Decided by rules | Longest wait for a decision |
| --- | --- | --- | --- | --- | --- | --- |
| model-service | 15 s | 2,000 of 2,000 | 2,000 | 0 | 1,058 | 0.4 s |
| decision-service | 5 s | 2,001 of 2,001 | 2,001 | 0 | 0 | 10.5 s |
| redis | 5 s | 2,001 of 2,001 | 2,001 | 0 | 0 | 5.5 s |
| kafka | 10 s | 2,001 of 2,001 | 2,001 | 0 | 0 | 25.6 s |

- [An earlier run](https://github.com/damodharg6/fraudshield/actions/runs/51106255537): 8,003 accepted, 0 lost, longest wait 26.8 s.
- [An earlier run](https://github.com/damodharg6/fraudshield/actions/runs/51103362109), before Kafka's waiting time for a missing reader was set to 10 seconds: 8,002 accepted, 0 lost, longest wait 45.2 s.
