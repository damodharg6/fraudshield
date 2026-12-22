# Questions and answers

The questions people ask most about this design, with short answers.

## 1. Setup

**Why Kafka and not a simple call from one service to the other?**
A call fails when the other service is down. Kafka keeps the payment until the decision service is back, and keeps each
card's payments in order. The price is one more system to run, and that the decision comes a moment later.

**What does "healthy" mean in this project?**
A service is healthy when it can do its own work: it reaches its database and Kafka. The decision service is healthy
without the model, because it can still decide with rules.

**How do you keep passwords out of Git?**
`make up` writes a private `.env` file with random passwords. Git ignores the file. Only `.env.example` is saved, and
it has no real values.

## 2. Data and models

**Why not report accuracy?**
Only 0.5% of the payments are fraud. A program that always says "honest" is 99.5% accurate and useless. We report how
much fraud is found, how many stopped payments really are fraud, and PR-AUC.

**How did you stop the model from seeing the future?**
The split is by time: learn from the first 18 months, choose on the next three, test on the last three. Each fact uses
only earlier payments. In the transformer a mask hides later payments, and a test checks it.

**Why does it look at 50 earlier payments?**
It was a first guess, and it is more than needed. Trained again with shorter histories, the transformer is just as good
with ten payments. Without any history it finds 70% of the fraud, and with ten payments 94%. See
[results](results.md).

**Is the transformer worth it?**
It adds 0.025 PR-AUC over LightGBM alone, and the 95% range of the gain is above zero. Both together are best. Counted
per theft, both together stop 74% at the first stolen payment and each model alone stops 67%. With 125 thefts that gap
is not certain.

## 3. Payment stream

**The same payment arrives twice at the same moment. What happens?**
Both requests try to insert the same primary key. The database lets one win. The other one sees that the content is the
same and also answers "accepted". A test sends one payment 50 times at once.

**Why the outbox table?**
Saving to PostgreSQL and sending to Kafka are two systems, and the program can stop between them. With the outbox, the
payment and its message are saved in one transaction. Sending can be repeated safely, because the decision service
ignores repeats.

**Is this "exactly once"?**
The message can be delivered more than once. The effect happens once, because the first decision is saved under the
payment ID and stays.

## 4. Live features and scores

**How do you know that the live facts are the same as in training?**
We compare results. 600 payments give the same 14 facts in Python, Java and TypeScript, and an end-to-end check compares
live scores with training scores.

**What if Redis is empty or wrong?**
Redis is only a fast copy. If a card is missing, its last 50 payments come from PostgreSQL. A test empties Redis and
compares again.

**Where do the reasons come from, and what is their limit?**
They are SHAP values of LightGBM: how much each fact moved its score. LightGBM is 30% of the final chance. The
transformer has no such simple list, so the reasons do not explain everything.

## 5. Failures

**The model is slow. What does the customer notice?**
We wait at most 150 ms. Then rules decide. If half of the last 20 calls failed, we stop asking for five seconds.

**Why do the rules never stop a payment?**
Only 8% of the payments the rules point at are fraud. Stopping the other 92% because our own model is down would be
unfair, so a person looks instead.

**What is still weak?**
If PostgreSQL is down for more than a minute, messages go to the dead-letter topic and a person has to send them again.
There is one Kafka broker and one database, so losing a disk loses data.

## 6. Review desk and monitoring

**How do you make sure nobody changes a decision afterwards?**
Database triggers refuse every update and delete on decisions and reviews. An administrator of the database could still
remove the triggers, so a real system would also copy the records to a place they cannot reach.

**Which alerts did you choose, and why so few?**
Four, and each needs a person: rules decide more than 5%, decisions take over a second, a message was set aside, a
service is down. More alerts teach people to ignore them.

**How can the desk work with a server and also without one?**
The screens use one interface, `FraudSystem`. One class talks to the services, another runs the model in the browser.

## 7. Load test

**How did you measure speed?**
k6 sends payments at a fixed rate and does not wait for slow answers. If the sender waits, a slow system looks fast.
The time is from "received" to "decided", not only the first answer.

**What did the test teach you?**
Kafka used one and a half processors while doing nothing. Its health check started a whole Java program every five
seconds. Checking the port instead brought it to 2%.

After the decision service was killed for five seconds, some payments waited 45 seconds. By default Kafka waits that
long before it gives up on a reader that disappeared. We set it to 10 seconds, and the longest wait became 11.6 seconds.

**How would you make it ten times faster?**
More topic partitions and more copies of the decision and model services, because one card always stays in one
partition. Then PostgreSQL becomes the limit, so saving decisions in groups would be next. Measure after each step.
