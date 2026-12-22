package com.fraudshield.decision;

import com.fraudshield.decision.Score.Outcome;
import com.fraudshield.decision.Score.Reason;
import com.fraudshield.events.PaymentReceived;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * Simple rules for when the model cannot answer. They raise many false alarms, so they never block a payment. They
 * only ask a person to look. The rules() step in train.py measures the same rules on the test months.
 */
@Component
class FallbackRules implements Scorer {

    static final String VERSION = "rules-1";

    private static final int TIMES_USUAL = 4;
    private static final long LARGE_PAISE = 18_000_00;
    private static final long LARGE_AT_NIGHT_PAISE = 13_500_00;

    @Override
    public Score score(PaymentReceived payment, Features features, List<PastPayment> history) {
        List<Reason> reasons = new ArrayList<>();
        if (features.amountToMean() >= TIMES_USUAL && features.amountPaise() >= LARGE_PAISE)
            reasons.add(new Reason("amount_to_mean", null));
        boolean night = features.hourUtc() >= 22 || features.hourUtc() < 4;
        if (night && features.amountPaise() >= LARGE_AT_NIGHT_PAISE) reasons.add(new Reason("hour_utc", null));
        return new Score(reasons.isEmpty() ? Outcome.APPROVE : Outcome.REVIEW, null, VERSION, List.copyOf(reasons));
    }
}
