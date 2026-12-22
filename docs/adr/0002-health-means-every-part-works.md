# 2. Healthy means every part works

**Status:** accepted, December 2026

**Problem.** A service can be running but useless, for example when it cannot reach Kafka.

**Decision.** The health page checks PostgreSQL, Redis and Kafka. `make up` waits for it before it reports success.

**Why.** Spring Boot checks PostgreSQL and Redis by itself but not Kafka, so we added `KafkaHealthIndicator`. It
asks Kafka which brokers it has and gives up after two seconds.

**What we give up.** If this page were used to restart the service automatically, a short Kafka problem would
restart a healthy program. For that purpose, use `/actuator/health/liveness`, which checks only the program itself.
