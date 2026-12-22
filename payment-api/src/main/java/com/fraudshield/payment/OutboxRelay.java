package com.fraudshield.payment;

import com.fraudshield.payment.PaymentIntake.MessageSaved;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Moves saved messages to Kafka, oldest first, and deletes them only after Kafka confirmed them. If the program
 * stops in between, a message is sent twice, never lost. The decision service ignores the second one.
 */
@Component
class OutboxRelay implements SmartLifecycle {

    private static final Logger LOG = LoggerFactory.getLogger(OutboxRelay.class);
    private static final int BATCH = 500;
    private static final long CHECK_EVERY_MS = 500;
    private static final long WAIT_AFTER_FAILURE_MS = 1000;
    private static final long KAFKA_TIMEOUT_S = 15;

    private final PaymentStore store;
    private final KafkaTemplate<String, String> kafka;
    private final TransactionTemplate transaction;
    private final Semaphore waiting = new Semaphore(0);
    private volatile Thread worker;

    OutboxRelay(PaymentStore store, KafkaTemplate<String, String> kafka, TransactionTemplate transaction) {
        this.store = store;
        this.kafka = kafka;
        this.transaction = transaction;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void wakeUp(MessageSaved event) {
        waiting.release();
    }

    private void run() {
        while (worker == Thread.currentThread()) {
            try {
                // The signal gives speed. The time limit finds messages that an earlier crash left behind.
                boolean _ = waiting.tryAcquire(CHECK_EVERY_MS, TimeUnit.MILLISECONDS);
                waiting.drainPermits();
                while (sendBatch() == BATCH) {}
            } catch (InterruptedException _) {
                return;
            } catch (RuntimeException e) {
                LOG.warn("Could not send the waiting messages. They stay saved, and we try again.", e);
                pause();
            }
        }
    }

    private int sendBatch() {
        Integer sent = transaction.execute(_ -> {
            if (!store.becomeTheOnlyRelay()) return 0;
            List<PaymentStore.Message> messages = store.oldestMessages(BATCH);
            if (messages.isEmpty()) return 0;
            CompletableFuture<?>[] sending = messages.stream()
                    .map(m -> kafka.send(m.topic(), m.key(), m.body()))
                    .toArray(CompletableFuture[]::new);
            CompletableFuture.allOf(sending)
                    .orTimeout(KAFKA_TIMEOUT_S, TimeUnit.SECONDS)
                    .join();
            store.deleteMessages(messages.stream().map(PaymentStore.Message::id).toList());
            return messages.size();
        });
        return sent == null ? 0 : sent;
    }

    private static void pause() {
        try {
            Thread.sleep(WAIT_AFTER_FAILURE_MS);
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
        }
    }

    @Override
    public void start() {
        Thread thread = Thread.ofPlatform().name("outbox-relay").unstarted(this::run);
        worker = thread;
        thread.start();
    }

    @Override
    public void stop() {
        Thread stopping = worker;
        worker = null;
        if (stopping == null) return;
        waiting.release();
        try {
            stopping.join(TimeUnit.SECONDS.toMillis(KAFKA_TIMEOUT_S));
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
        }
    }

    @Override
    public boolean isRunning() {
        return worker != null;
    }
}
