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
