# 5. Accept a payment once, and never lose it

**Status:** accepted, December 2026

**Problem.** A shop's computer sends a payment again when it gets no answer. That must not become two payments. And
when we say "accepted", the payment must reach the decision service, even if Kafka is down at that moment or our
program stops one line later.

**Decision.**

1. The sender gives each payment an ID. The ID is the primary key in PostgreSQL, so the database lets only one of 50
   simultaneous requests win. A repeat with the same content gets the same answer. A repeat with different content is
   refused (409).
2. The payment and its message are saved in one transaction (a transactional outbox). A second thread, the relay,
   sends the messages to Kafka and deletes them only after Kafka confirmed them.
3. The decision service saves its decision with the payment ID as primary key. If Kafka delivers a message twice, the
   first decision stays.

**Why not write to PostgreSQL and Kafka directly?** If the program stops between the two, one of them has the payment
and the other does not. No order of the two steps fixes this.

**Keeping the order.** Kafka keeps messages with the same key (the card) in order. Only one relay may send at a time,
which a PostgreSQL advisory lock makes sure of, so two copies of the API cannot mix up a card's payments.

**What we give up.** The answer "accepted" does not contain the decision. It follows a few milliseconds later and has
to be asked for. A real card terminal needs the decision in the same answer, so a real version would wait for it for a
short time.

**How we know it works.** `PaymentApiIT` sends one payment 50 times at once, and stops Kafka while payments arrive.
The [failure test](../results.md) kills Kafka and the decision service while payments keep coming.
