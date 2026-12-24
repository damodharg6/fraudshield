package com.fraudshield.decision;

import java.util.List;

/**
 * What a scorer thinks of a payment.
 *
 * @param chance the chance of fraud from 0 to 1, or null when rules were used, because rules have no chance
 * @param version which model or rules gave the answer
 * @param reasons the strongest reasons first
 */
record Score(Outcome outcome, Double chance, String version, List<Reason> reasons) {

    enum Outcome {
        APPROVE,
        REVIEW,
        BLOCK
    }

    /** @param weight how strongly it pushed the score up (positive) or down (negative). Null for rules. */
    record Reason(String feature, Double weight) {}
}
