# FraudShield

[![CI](https://github.com/damodharg6/fraudshield/actions/workflows/ci.yml/badge.svg)](https://github.com/damodharg6/fraudshield/actions/workflows/ci.yml)

FraudShield decides on a card payment while it happens. It gives each payment a chance of fraud, then **approves** it,
**stops** it or **asks a person**, and it says why.

**[Try it in your browser](https://fraudshield-two-theta.vercel.app/)**. The page has a one-minute film and the review
desk with the real model. Nothing to install. All cards and payments are simulated.

[![The review desk: a payment of ₹85,500 at night is stopped, with the reasons and the card's last 50 payments](docs/images/review-desk.png)](https://fraudshield-two-theta.vercel.app/desk.html)

## Results

| | Simple rules | FraudShield |
| --- | --- | --- |
| Fraud that is found | 74.3% | **95.0%** |
| Honest payments stopped by mistake, per 1,000 | 39.5 | **0.64** |

Measured on 269,100 payments from three months the models never saw.

- **Fast:** 400 payments a second on one machine with 4 processors. Half of the decisions took less than 11 ms, and
  99 of 100 less than 234 ms.
- **Nothing lost:** the model, the decision service, Redis and Kafka were killed one after the other while payments kept
  coming. All 8,003 accepted payments got their decision.
- **The same live as in training:** real simulated customers go through the running system, and every score is compared
  with training.

Every number comes from a script that you can run again. The method, more numbers and what is still weak are in
[docs/results.md](docs/results.md).

## How it works

```mermaid
flowchart LR
    Shop([Payment]) --> API[Payment API<br/>Java]
    API -- payment and message,<br/>one transaction --> DB[(PostgreSQL)]
    DB -- outbox --> K[(Kafka<br/>in order per card)]
    K --> D[Decision service<br/>Java]
    D <-- last 50 payments --> R[(Redis)]
    D -- 150 ms at most --> M[Model service<br/>Python]
    D -. model down .-> F[Simple rules]
    D -- decision and reasons --> DB
    DB --> W[Review desk<br/>React]
    W -- fraud or genuine --> DB
```

**Two models together.** A small transformer (PyTorch, 105,249 weights) reads a card's last 50 payments in order, like
words in a sentence. LightGBM reads 14 facts about the new payment and gives the reasons. Together they find more than
each one alone.

**Built to keep working.**

| What goes wrong | What happens |
| --- | --- |
| The same payment is sent 50 times at once | It counts once. The database decides which request wins |
| Kafka is down | Payments are accepted, saved, and sent when Kafka is back |
| The model is slow or gone | A circuit breaker switches to rules. They can ask a person, but never stop a payment |
| Redis loses its memory | The card's history is read from PostgreSQL |
| The decision service crashes halfway | The message is read again, and the first decision stays |
| Somebody tries to change a decision | The database refuses |

Tests check each line of this table with real containers.

## Start it

You need Docker with Compose, Python 3 and `make`.

```bash
git clone https://github.com/damodharg6/fraudshield.git
cd fraudshield
make up
make demo
```

Then open the review desk at <http://127.0.0.1:8022>. `make up` writes a private `.env` file with random passwords and
waits until everything is healthy. `make demo` sends the payments of 24 simulated cards.

| Command | What it does |
| --- | --- |
| `make monitoring` | Adds Prometheus and a Grafana [dashboard](docs/images/dashboard.png) at <http://127.0.0.1:3005> |
| `make e2e` | Sends the sample through the system and compares every score with training |
| `make test` | All Java tests, with real PostgreSQL, Redis and Kafka (needs Java 25) |
| `make test-ml`, `make web test-web` | Tests of the models (needs [uv](https://docs.astral.sh/uv/)) and of the website (needs Node 26) |
| `make load` | Measures the speed, then stops one part after the other |
| `make data train export` | Makes the payments and trains everything again |
| `make down` | Stops everything and keeps the data |

## Where things are

| Folder | What |
| --- | --- |
| [`payment-api`](payment-api) | Accepts payments once, and sends them on through an outbox |
| [`decision-service`](decision-service) | Facts, score, decision, reviews and the audit trail |
| [`payment-events`](payment-events) | The message that both services share |
| [`ml`](ml) | Data, both models, training, and the model service |
| [`web`](web) | Landing page and review desk |
| [`monitoring`](monitoring), [`loadtest`](loadtest) | Dashboard, alerts and load test |
| [`docs/adr`](docs/adr) | Why each big choice was made, and what it costs |
| [`docs/questions.md`](docs/questions.md) | Short answers to common questions about the design |

**The code is split so that parts can be exchanged.** The decision service asks a `Scorer` and does not know if the
model or the rules answer. The history of a card is behind `CardHistory`, and the desk works with any `FraudSystem`: the
live services, or the model in the browser.

## What it cannot do

- The payments are simulated, with American spending habits and every dollar turned into ₹90. Real thieves also change
  what they do, so real fraud is harder to find.
- The limit for stopping was set for 90% precision and gave 86.9% on later months. It needs regular checks.
- The shop gets "accepted" at once and the decision a few milliseconds later. A card terminal needs both in one answer.
- One Kafka broker and one database: losing a disk loses data.
- The review desk has no login.
