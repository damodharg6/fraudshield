# 7. Keep deciding when a part is down

**Status:** accepted, December 2026

**Problem.** The model is a separate service. It can be slow, wrong or gone. Payments do not wait for that.

**Decision.** The decision service asks a `Scorer`. `ReliableScorer` wraps two of them: the model and simple rules.

| What happens | What we do |
| --- | --- |
| No answer in 150 ms, an error, or a chance outside 0 to 1 | The rules decide this payment |
| Half of the last 20 questions failed | Stop asking for 5 seconds (circuit breaker), then try five payments |
| A message cannot be read | Put it in the topic `payments-dead-letter` at once and go on |
| PostgreSQL or Redis is down | Try again for a minute, with longer and longer waits. After that the message goes to `payments-dead-letter` too |

**The rules never stop a payment.** On our test months only 8% of the payments they point at are fraud. They may ask a
person, but stopping honest customers because our own model is down would be wrong.

**What we give up.** While the rules decide, more fraud gets through and more payments wait for a person. The saved
decision says who made it (`version`, and an empty `chance`), so these payments can be looked at again later.

After an outage of more than a minute, a person has to send the messages in `payments-dead-letter` again. A program for
that is not built yet.

**Health.** The decision service reports "healthy" without the model, on purpose. Restarting it would not bring the
model back. An alert tells a person when the rules decide more than 5% of the payments.
