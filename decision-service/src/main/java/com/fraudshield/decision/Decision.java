package com.fraudshield.decision;

import com.fraudshield.decision.Score.Outcome;
import com.fraudshield.decision.Score.Reason;
import java.time.Instant;
import java.util.List;

/** A saved decision, with everything that is needed to explain it later. */
record Decision(
        String paymentId,
        String cardId,
        Instant paidAt,
        long amountCents,
        String category,
        String merchant,
        Outcome outcome,
        Double chance,
        String version,
        List<Reason> reasons,
        Features features,
        Instant receivedAt,
        Instant decidedAt) {}
