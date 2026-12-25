# FraudShield

[![CI](https://github.com/damodharg6/fraudshield/actions/workflows/ci.yml/badge.svg)](https://github.com/damodharg6/fraudshield/actions/workflows/ci.yml)

Developed by [Giddaluru Damodhar](https://github.com/damodharg6) · [MIT License](LICENSE)

FraudShield decides on a card payment while it happens. It gives each payment a chance of fraud, then **approves** it,
**stops** it or **asks a person**, and it says why.

**[Try it in your browser](https://fraudshield-two-theta.vercel.app/)**. Nothing to install. All cards and payments are
simulated.

The website is one long till receipt, and it comes out of a card machine at the bottom of the screen. It starts with a
game: five real decisions of the model, and you say which payments to let through and which to stop. Then it prints what
you did, what the model did and what was true. The model gets one of the five wrong, and it asks a person about another.

[![The game on the website: a payment of ₹28,755 at a restaurant, and a card machine with the keys "Let it through" and "Stop it"](docs/images/game.png)](https://fraudshield-two-theta.vercel.app/)

At the **[review desk](https://fraudshield-two-theta.vercel.app/desk.html)** you make your own payments with the card
machine. The real model decides in your browser, and each receipt says why. Earlier receipts lie in three trays:
approved, stopped, and waiting for a person. There is also a
[one-minute film](https://fraudshield-two-theta.vercel.app/film/demo.mp4).

[![The review desk: the receipt of a payment of ₹85,500 at night is stamped "Stopped", with the reasons, between the trays with earlier receipts](docs/images/review-desk.png)](https://fraudshield-two-theta.vercel.app/desk.html)

## Results

| | Simple rules | FraudShield |
| --- | --- | --- |
| Fraud that is found | 74.3% | **95.0%** |
| Honest payments stopped by mistake, per 1,000 | 39.5 | **0.64** |

Measured on 269,100 payments from three months the models never saw.

- **Fast:** 600 payments a second on one machine with 4 processors. Half of the decisions took less than 15 ms, and
  99 of 100 less than 131 ms. The slowest of three runs managed 400.
- **Nothing lost:** the model, the decision service, Redis and Kafka were killed one after the other while payments kept
  coming. In three runs, all 24,008 accepted payments got their decision.
- **The same live as in training:** real simulated customers go through the running system, and every score is compared
  with training.

Every number comes from a script that you can run again. The method, more numbers and what is still weak are in
[docs/results.md](docs/results.md).

**[Read the paper (PDF)](frontend/public/fraudshield-paper.pdf)**, written in the IEEE format. It has not been reviewed or
published. It compares FraudShield with five published papers, and its source is in [`docs/paper`](docs/paper).

## What is different here

- **Its bad days were measured.** None of the five papers that we compared reports what happens when a part is killed.
- **Without the model, nobody is blocked.** The backup rules may only ask a person. If they could block, they would
  refuse 40 of every 1,000 honest payments. The model refuses 0.64.
- **The same answer everywhere.** Facts are worked out in Python, Java and TypeScript, and tests compare all three.
- **The simulator was repaired first.** Its dates gave the category of a payment away, so a model could learn the
  calendar and not fraud. [How it was found](docs/adr/0003-fix-the-simulated-data.md)

Each building block is well known. What we did not find in those papers is all of them together, measured while parts
fail.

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

## The folders

```text
fraudshield/
├── frontend/        the till-receipt website with the game, and the review desk (React)
├── backend/         Java: takes payments, decides on them, and keeps the audit trail
│   ├── payment-api/        accepts each payment once and sends it on through an outbox
│   ├── decision-service/   facts, score, decision and reviews
│   └── payment-events/     the message that both services share
├── ai/              Python: simulated payments, both models, training, and the model service
├── operations/      dashboard, alerts, load test, and the tests of the running system
├── docs/            results, big choices with their cost, questions, and the paper
├── compose.yaml     starts everything together
├── Makefile         one short command for every job
└── .env.example     the names of the settings; your own .env stays on your computer
```

Good places to start reading: [why each big choice was made](docs/adr) and
[short answers to common questions about the design](docs/questions.md).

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

## License

The code has the [MIT License](LICENSE). The customers, shops and spending habits come from the
[Sparkov generator](https://github.com/namebrandon/Sparkov_Data_Generation), which has the MIT License too. The website
uses the font [Archivo](https://github.com/Omnibus-Type/Archivo) under the SIL Open Font License.

Developed by [Giddaluru Damodhar](https://github.com/damodharg6), final-year B.Tech student in Computer Science.
