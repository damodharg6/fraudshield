#!/usr/bin/env bash
# Writes something to PostgreSQL, Redis and Kafka, reads it back, then removes it.
set -euo pipefail
read -r -a compose <<< "${COMPOSE:-docker compose}"
run() { "${compose[@]}" exec -T "$@"; }
word="smoke-$RANDOM-$$"
kafka() { local tool=$1; shift; run -e KAFKA_HEAP_OPTS=-Xmx128m kafka "/opt/kafka/bin/$tool" --bootstrap-server kafka:19092 "$@"; }
trap 'kafka kafka-topics.sh --delete --topic "$word" > /dev/null 2>&1 || true; run redis redis-cli del "$word" > /dev/null || true' EXIT

got=$(run postgres sh -c "psql -qtA -v ON_ERROR_STOP=1 -U \$POSTGRES_USER -d \$POSTGRES_DB -c \"create temp table t(v text); insert into t values ('$word'); select v from t\"")
[ "$got" = "$word" ] && echo "PostgreSQL: wrote and read back"

run redis redis-cli set "$word" "$word" > /dev/null
[ "$(run redis redis-cli get "$word")" = "$word" ] && echo "Redis: wrote and read back"

kafka kafka-topics.sh --create --topic "$word" --partitions 1 > /dev/null
echo "$word" | kafka kafka-console-producer.sh --topic "$word"
got=$(kafka kafka-console-consumer.sh --topic "$word" --from-beginning --max-messages 1 --timeout-ms 15000 2> /dev/null)
[ "$got" = "$word" ] && echo "Kafka: wrote and read back"
