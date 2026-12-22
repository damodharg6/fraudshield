# 4. A transformer and LightGBM together

**Status:** accepted, December 2026

**Problem.** Fraud shows in one payment (a large amount at night) and also in the order of payments (three quick
purchases in shops the owner never uses). We wanted to know if a neural network that reads the order is worth its cost.

**Decision.** Use both. LightGBM reads 14 features. A small transformer (105,249 weights, two layers) reads the last
50 payments and the new one, like words in a sentence. The final chance is 70% transformer and 30% LightGBM.

**Why not only one?**

| Test months | PR-AUC | Fraud found |
| --- | --- | --- |
| LightGBM | 0.945 | 88.7% |
| Transformer | 0.970 | 94.0% |
| Both | 0.977 | 95.0% |

The gaps stay when we draw the customers again and when we train from other random starting points. See
[results](../results.md).

**Where the gain is.** Counted per theft and not per payment, both together stop 74% of the thefts at the first stolen
payment. Each model alone stops 67%. By the third payment all of them have noticed nearly every theft.

**A fair comparison.** Both models see exactly the same 50 payments. A mask stops the transformer from looking at
later payments, and a test checks this.

**In production** the transformer runs as an ONNX file, so the service does not need PyTorch. The transformer takes
0.35 ms and LightGBM 0.05 ms per payment (`make timing`). Explaining a score takes about 2.2 ms, five times longer
than the score itself, so only payments that are not approved get reasons.

**What we give up.** The reasons come from LightGBM only. They explain 30% of the final chance, not all of it.
