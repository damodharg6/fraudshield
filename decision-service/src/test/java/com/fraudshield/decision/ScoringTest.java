package com.fraudshield.decision;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fraudshield.decision.Score.Outcome;
import com.fraudshield.events.PaymentReceived;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.json.JsonMapper;

/** The model's answer, and what happens when there is no good answer. */
class ScoringTest {

    private static final long DAY_AT_NOON = 1_765_800_000_000L; // 15 December 2025, 12:00 UTC
    private static final Duration TIMEOUT = Duration.ofMillis(150);

    private final FakeModel fake = new FakeModel();
    private final ModelClient model = new ModelClient(new ModelSettings(fake.url(), TIMEOUT), new JsonMapper());

    @AfterEach
    void stop() {
        fake.close();
    }

    @ParameterizedTest
    @CsvSource({"0.19, APPROVE", "0.2, REVIEW", "0.59, REVIEW", "0.6, BLOCK", "1.0, BLOCK"})
    void theModelsCutOffsDecide(double chance, Outcome expected) {
        fake.chance = chance;
        assertThat(ask(model, 50_00, DAY_AT_NOON).outcome()).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource({"500, 0.1", "200, 1.5", "200, -0.1"})
    void aStrangeAnswerIsAnError(int status, double chance) {
        fake.status = status;
        fake.chance = chance;
        assertThatThrownBy(() -> ask(model, 50_00, DAY_AT_NOON)).isInstanceOf(RuntimeException.class);
    }

    @Test
    void aSlowModelIsNotWaitedFor() {
        fake.delayMs = 3000;
        long started = System.nanoTime();
        assertThatThrownBy(() -> ask(model, 50_00, DAY_AT_NOON)).isInstanceOf(RuntimeException.class);
        assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(1));
    }

    @Test
    void whenTheModelKeepsFailingWeStopAskingAndTheRulesDecide() {
        fake.status = 500;
        var reliable = new ReliableScorer(model, new FallbackRules(), new SimpleMeterRegistry());
        for (int i = 0; i < 100; i++) {
            Score score = reliable.score(payment(50_00, DAY_AT_NOON), features(50_00, DAY_AT_NOON), List.of());
            assertThat(score.version()).isEqualTo(FallbackRules.VERSION);
            assertThat(score.chance()).isNull();
        }
        assertThat(reliable.state()).isEqualTo(CircuitBreaker.State.OPEN);
        assertThat(fake.calls).hasValue(10);
    }

    @ParameterizedTest
    @CsvSource({
        "15000, 12, APPROVE", // not large for this card
        "20000, 12, REVIEW", // 4 times the usual 50.00
        "14999, 23, APPROVE",
        "15000, 23, REVIEW", // at night
        "15000, 3, REVIEW",
        "15000, 4, APPROVE",
    })
    void theRulesAskAPersonButNeverBlock(long cents, int hour, Outcome expected) {
        long at = DAY_AT_NOON + (hour - 12) * 3_600_000L;
        assertThat(ask(new FallbackRules(), cents, at).outcome()).isEqualTo(expected);
    }

    private static Score ask(Scorer scorer, long cents, long at) {
        return scorer.score(payment(cents, at), features(cents, at), List.of());
    }

    private static Features features(long cents, long at) {
        var before = new PastPayment("p0", at - 7_200_000, 50_00, "home", 40, -73, -1, 0, -1);
        return FeatureCalculator.calculate(payment(cents, at), List.of(before));
    }

    private static PaymentReceived payment(long cents, long at) {
        return new PaymentReceived("p1", "card-1", at, cents, "home", "Shop", 40, -73, 40, -73, at);
    }
}
