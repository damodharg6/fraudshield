# FraudShield

FraudShield decides, while a payment is happening, whether to **approve** it, **block** it or send it to a
person for **review**, and it says why. All data is simulated. No real card data is used.

> **Status: phase 2 of 7.** The models are trained and measured. On unseen months they find 95% of the fraud, and
> 87% of the payments they stop really are fraud. Live decisions and the review screen are not built yet.

## The problem

A payment company has a very short time to decide whether a payment is safe. Blocking too much annoys honest
customers. Blocking too little loses money. A useful system has to be fast, explain itself, keep working when
the model is down, and never decide the same payment twice.

## The plan

```mermaid
flowchart LR
    C[Payment] --> API[Payment API<br/>Java] --> K[(Kafka<br/>ordered by card)]
    K --> D[Decision service<br/>Java]
    D <--> R[(Redis<br/>recent behaviour)]
    D <--> M[Model service<br/>Python]
    D --> P[(PostgreSQL<br/>decisions and reasons)]
    P --> W[Review screen]
    W -- fraud or genuine --> M
```

| Phase | What | State |
| --- | --- | --- |
| 1 | One command starts everything, tests and CI | Done |
| 2 | Simulated data, split by time, baseline, LightGBM and a transformer compared | [Done](docs/results.md) |
| 3 | Payment stream where a repeated payment gets one decision | Next |
| 4 | Live behaviour features, scores and reasons | |
| 5 | Decisions continue when the model is down | |
| 6 | Review screen, audit history, monitoring | |
| 7 | Load test and measured results | |

## Start it

You need Docker with Compose, Python 3 and `make`. Java is only needed to run the tests.

```bash
git clone https://github.com/damodharg6/fraudshield.git
cd fraudshield
make up
```

`make up` writes a private `.env` file with random passwords, builds the service, starts everything and waits
until it is healthy. Then open <http://127.0.0.1:8020/actuator/health>.

| Command | What it does |
| --- | --- |
| `make smoke` | Writes to PostgreSQL, Redis and Kafka and reads it back |
| `make test-unit` | Fast tests, no Docker needed (Java 25) |
| `make test` | All tests, with real PostgreSQL, Redis and Kafka containers (Java 25) |
| `make down` | Stops everything and keeps the data |

## Design decisions

Short notes on the big choices are in [docs/adr](docs/adr).
