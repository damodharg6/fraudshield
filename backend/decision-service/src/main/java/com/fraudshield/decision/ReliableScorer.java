package com.fraudshield.decision;

import com.fraudshield.events.PaymentReceived;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import io.github.resilience4j.micrometer.tagged.TaggedCircuitBreakerMetrics;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

/**
 * Always gives a score. It asks the model first and uses the rules if the model fails or is slow.
 *
 * <p>The circuit breaker counts failures. When half of the last 20 calls fail, it stops asking for five seconds, so
 * payments do not all wait for a model that is down. Then it tries a few calls to see if the model is back.
 */
@Component
@Primary
class ReliableScorer implements Scorer {

    private static final Logger LOG = LoggerFactory.getLogger(ReliableScorer.class);

    private final Scorer model;
    private final Scorer rules;
    private final CircuitBreaker breaker;

    ReliableScorer(
            @Qualifier("modelClient") Scorer model, @Qualifier("fallbackRules") Scorer rules, MeterRegistry metrics) {
        this.model = model;
        this.rules = rules;
        var registry = CircuitBreakerRegistry.of(CircuitBreakerConfig.custom()
                .slidingWindowSize(20)
                .minimumNumberOfCalls(10)
                .failureRateThreshold(50)
                .waitDurationInOpenState(Duration.ofSeconds(5))
                .permittedNumberOfCallsInHalfOpenState(5)
                .automaticTransitionFromOpenToHalfOpenEnabled(true)
                .build());
        this.breaker = registry.circuitBreaker("model");
        TaggedCircuitBreakerMetrics.ofCircuitBreakerRegistry(registry).bindTo(metrics);
        breaker.getEventPublisher()
                .onStateTransition(event -> LOG.warn("Model circuit breaker: {}", event.getStateTransition()));
    }

    @Override
    public Score score(PaymentReceived payment, Features features, List<PastPayment> history) {
        try {
            return breaker.executeSupplier(() -> model.score(payment, features, history));
        } catch (CallNotPermittedException _) {
            return rules.score(payment, features, history); // the breaker already wrote why
        } catch (RuntimeException e) {
            LOG.warn("The model did not answer, so the rules decide: {}", e.toString());
            return rules.score(payment, features, history);
        }
    }

    CircuitBreaker.State state() {
        return breaker.getState();
    }
}
