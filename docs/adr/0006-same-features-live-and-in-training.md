# 6. The same facts live as in training

**Status:** accepted, December 2026

**Problem.** The model learns from facts such as "the usual amount of this card". Training works them out in Python
for 1.8 million payments. Live, the Java service works them out for one payment. If the two differ only a little, the
model quietly gets worse, and no error shows it.

**Decision.**

- Both sides use the same definition: the last 50 payments of the card, worked out from the raw payments every time.
  There are no running totals that could drift.
- Redis holds these 50 payments per card, sorted by time. PostgreSQL has them too. If Redis is empty, the service
  fills it again from PostgreSQL.
- Tests compare the results, not the code. 600 payments from Python must give the same 14 facts in Java and in the
  browser. `make e2e` sends real simulated customers through the running system and compares every score with training.

**What we give up.** Reading 50 payments costs more than reading one saved total. In return, every fact can be checked
by hand. A late payment is also handled correctly, because the facts are always worked out from the sorted list.

**What we learned.** The first version of the comparison test failed for one card. The test had picked a card with too
few payments, and the code was right. That is why the test now uses whole cards.
