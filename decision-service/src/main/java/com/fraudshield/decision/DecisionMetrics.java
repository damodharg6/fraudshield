package com.fraudshield.decision;

import com.fraudshield.decision.Score.Outcome;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import org.springframework.stereotype.Component;

/** The numbers that Prometheus collects about decisions. */
@Component
class DecisionMetrics {

    private final MeterRegistry registry;
    private final Counter deadLetters;

    DecisionMetrics(MeterRegistry registry) {
        this.registry = registry;
        // Made at the start, so the dashboard shows 0 and not "no data".
        for (Outcome outcome : Outcome.values())
            for (String by : new String[] {"model", "rules"}) time(outcome, by);
        this.deadLetters = Counter.builder("fraudshield.dead.letters")
                .description("Messages put aside because they could not be handled")
                .register(registry);
    }

    void decided(Score score, Instant receivedAt, Instant decidedAt) {
        time(score.outcome(), score.chance() == null ? "rules" : "model")
                .record(Duration.between(receivedAt, decidedAt));
    }

    void putAside() {
        deadLetters.increment();
    }

    private Timer time(Outcome outcome, String by) {
        return Timer.builder("fraudshield.decisions")
                .description("Decisions, and the time from receiving a payment to its decision")
                .tag("outcome", outcome.name().toLowerCase(Locale.ROOT))
                .tag("by", by)
                .publishPercentileHistogram()
                .minimumExpectedValue(Duration.ofMillis(1))
                .maximumExpectedValue(Duration.ofSeconds(30))
                .register(registry);
    }
}
