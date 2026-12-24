package com.fraudshield.decision;

import com.fraudshield.events.PaymentReceived;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;

/** The steps of one decision: remember, measure, score, save. */
@Service
class DecisionMaker {

    private final CardHistory history;
    private final Scorer scorer;
    private final DecisionStore store;
    private final DecisionMetrics metrics;
    private final Clock clock;

    DecisionMaker(CardHistory history, Scorer scorer, DecisionStore store, DecisionMetrics metrics, Clock clock) {
        this.history = history;
        this.scorer = scorer;
        this.store = store;
        this.metrics = metrics;
        this.clock = clock;
    }

    /** Kafka may deliver the same payment again. Every step is safe to repeat, and the first decision stays. */
    void decide(PaymentReceived payment) {
        List<PastPayment> past = history.before(payment);
        Features features = FeatureCalculator.calculate(payment, past);
        if (!store.exists(payment.paymentId())) {
            Score score = scorer.score(payment, features, past);
            Instant decidedAt = clock.instant();
            if (store.save(payment, features, score, decidedAt))
                metrics.decided(score, Instant.ofEpochMilli(payment.receivedAtMs()), decidedAt);
        }
        // Last, so a crash before this line repeats the whole message and nothing is forgotten.
        history.remember(payment.cardId(), PastPayment.of(payment, features));
    }
}
