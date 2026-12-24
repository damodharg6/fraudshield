package com.fraudshield.decision;

import com.fraudshield.events.PaymentReceived;
import java.time.Duration;
import java.util.List;
import java.util.stream.IntStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;

/**
 * Asks the model some practice questions before the first payment is read from Kafka.
 *
 * <p>The first questions after a start are slow, because Java loads its classes only when it needs them. Without
 * practice they take longer than a payment may wait, and the rules decide although the model is healthy. If the model
 * is really down, we start anyway after a few seconds.
 */
@Component
class ModelWarmUp implements SmartInitializingSingleton {

    private static final Logger LOG = LoggerFactory.getLogger(ModelWarmUp.class);
    private static final Duration LIMIT = Duration.ofSeconds(5);
    private static final Duration PAUSE = Duration.ofMillis(100);
    private static final int GOOD_ANSWERS = 50;

    // 50 usual payments, then one that is suspicious, so the model also has to give its reasons.
    private static final List<PastPayment> HISTORY = IntStream.range(0, FeatureCalculator.HISTORY)
            .mapToObj(hour -> payment(hour, "grocery_pos", 4_500_00))
            .map(payment -> PastPayment.of(payment, FeatureCalculator.calculate(payment, List.of())))
            .toList();
    private static final PaymentReceived PAYMENT = payment(FeatureCalculator.HISTORY, "shopping_net", 85_500_00);
    private static final Features FEATURES = FeatureCalculator.calculate(PAYMENT, HISTORY);

    private final Scorer model;

    ModelWarmUp(@Qualifier("modelClient") Scorer model) {
        this.model = model;
    }

    /** Spring calls this when everything is built, but before it starts to read from Kafka. */
    @Override
    public void afterSingletonsInstantiated() {
        if (warmUp(LIMIT)) LOG.info("The model is ready");
        else LOG.warn("The model is not ready, so the rules may decide the first payments");
    }

    /** @return true after enough good answers in a row, false if that takes longer than the limit */
    boolean warmUp(Duration limit) {
        long end = System.nanoTime() + limit.toNanos();
        int good = 0;
        while (good < GOOD_ANSWERS && System.nanoTime() < end) {
            if (answers()) good++;
            else {
                good = 0;
                if (!pause()) return false;
            }
        }
        return good == GOOD_ANSWERS;
    }

    private boolean answers() {
        try {
            model.score(PAYMENT, FEATURES, HISTORY);
            return true;
        } catch (RuntimeException e) {
            LOG.debug("No answer to a practice question: {}", e.toString());
            return false;
        }
    }

    private static boolean pause() {
        try {
            Thread.sleep(PAUSE);
            return true;
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private static PaymentReceived payment(int hour, String category, long paise) {
        long at = 1_765_832_400_000L + hour * 3_600_000L;
        return new PaymentReceived("practice-" + hour, "practice", at, paise, category, "Shop", 40, -73, 40, -73, at);
    }
}
