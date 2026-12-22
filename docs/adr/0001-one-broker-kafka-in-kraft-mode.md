# 1. One Kafka broker in KRaft mode

**Status:** accepted, December 2026

**Problem.** Payments must be handled in order for each card, and must not be lost if a service restarts. The
whole project also has to run on a laptop with 16 GB of memory.

**Decision.** Use Kafka, with one node that is both broker and controller (KRaft mode).

**Why.** Kafka keeps messages with the same key in order, so using the card as the key gives us the order we
need. It keeps messages on disk, so a service can restart and continue. KRaft removes the separate ZooKeeper
program and saves memory.

**What we give up.** One broker means one copy of the data. If its disk is lost, the messages are lost. A real
payment company would run at least three brokers with three copies. Our code would not change, only the settings.

**Also considered.** A PostgreSQL table used as a queue. It is simpler, but ordering by card across several
workers would be our own code to write and test.
