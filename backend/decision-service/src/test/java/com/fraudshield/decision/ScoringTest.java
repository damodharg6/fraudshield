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
        assertThat(ask(model, 4_500_00, DAY_AT_NOON).outcome()).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource({"500, 0.1", "200, 1.5", "200, -0.1"})
    void aStrangeAnswerIsAnError(int status, double chance) {
        fake.status = status;
        fake.chance = chance;
        assertThatThrownBy(() -> ask(model, 4_500_00, DAY_AT_NOON)).isInstanceOf(RuntimeException.class);
    }

    @Test
    void aSlowModelIsNotWaitedFor() {
        fake.delayMs = 3000;
        long started = System.nanoTime();
        assertThatThrownBy(() -> ask(model, 4_500_00, DAY_AT_NOON)).isInstanceOf(RuntimeException.class);
        assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(1));
    }

    @Test
    void practiceEndsWhenTheModelAnswersInTime() {
        assertThat(new ModelWarmUp(model).warmUp(Duration.ofSeconds(20))).isTrue();
        assertThat(fake.calls).hasValueGreaterThanOrEqualTo(50);
    }

    @Test
    void practiceGivesUpWhenTheModelIsDown() {
        fake.status = 500;
        long started = System.nanoTime();
        assertThat(new ModelWarmUp(model).warmUp(Duration.ofMillis(300))).isFalse();
        assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(2));
    }

    @Test
    void whenTheModelKeepsFailingWeStopAskingAndTheRulesDecide() {
        fake.status = 500;
        var reliable = new ReliableScorer(model, new FallbackRules(), new SimpleMeterRegistry());
        for (int i = 0; i < 100; i++) {
            Score score = reliable.score(payment(4_500_00, DAY_AT_NOON), features(4_500_00, DAY_AT_NOON), List.of());
            assertThat(score.version()).isEqualTo(FallbackRules.VERSION);
            assertThat(score.chance()).isNull();
        }
        assertThat(reliable.state()).isEqualTo(CircuitBreaker.State.OPEN);
        assertThat(fake.calls).hasValue(10);
    }

    @ParameterizedTest
    @CsvSource({
        "1350000, 12, APPROVE", // not large for this card
        "1800000, 12, REVIEW", // 4 times the usual 4,500.00
        "1349999, 23, APPROVE",
        "1350000, 23, REVIEW", // at night
        "1350000, 3, REVIEW",
        "1350000, 4, APPROVE",
    })
    void theRulesAskAPersonButNeverBlock(long paise, int hour, Outcome expected) {
        long at = DAY_AT_NOON + (hour - 12) * 3_600_000L;
        assertThat(ask(new FallbackRules(), paise, at).outcome()).isEqualTo(expected);
    }

    private static Score ask(Scorer scorer, long paise, long at) {
        return scorer.score(payment(paise, at), features(paise, at), List.of());
    }

    private static Features features(long paise, long at) {
        var before = new PastPayment("p0", at - 7_200_000, 4_500_00, "home", 40, -73, -1, 0, -1);
        return FeatureCalculator.calculate(payment(paise, at), List.of(before));
    }

    private static PaymentReceived payment(long paise, long at) {
        return new PaymentReceived("p1", "card-1", at, paise, "home", "Shop", 40, -73, 40, -73, at);
    }
}
