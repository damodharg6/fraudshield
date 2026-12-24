package com.fraudshield.decision;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Java (live) and Python (training) must give the same features, or the model gets numbers it never learned. */
class FeatureParityTest {

    @Test
    void javaAndPythonGiveTheSameFeatures() {
        Map<String, List<PastPayment>> histories = new HashMap<>();
        List<Examples> examples = Examples.read();
        assertThat(examples).hasSize(600);
        for (Examples example : examples) {
            var payment = example.payment();
            var history = histories.computeIfAbsent(payment.cardId(), _ -> new ArrayList<>());
            int from = Math.max(0, history.size() - FeatureCalculator.HISTORY);
            Features features = FeatureCalculator.calculate(payment, history.subList(from, history.size()));
            assertSame(features, example);
            history.add(PastPayment.of(payment, features));
        }
    }

    static void assertSame(Features features, Examples example) {
        double[] actual = features.toArray();
        for (int i = 0; i < actual.length; i++)
            assertThat(actual[i])
                    .as("%s of payment %s", Examples.NAMES.get(i), example.payment().paymentId())
                    .isCloseTo(example.expected()[i], within(1e-9 * Math.max(1, Math.abs(example.expected()[i]))));
    }
}
