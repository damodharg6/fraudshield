package com.fraudshield.decision;

import com.fraudshield.events.PaymentReceived;

/**
 * One earlier payment, as we remember it for each card. The last three values depend on the payment before it, so
 * we keep them instead of working them out again.
 */
record PastPayment(
        String paymentId,
        long paidAtMs,
        long amountCents,
        String category,
        double merchantLat,
        double merchantLong,
        long secondsSinceLast,
        double homeDistanceKm,
        double lastDistanceKm) {

    static PastPayment of(PaymentReceived payment, Features features) {
        return new PastPayment(
                payment.paymentId(),
                payment.paidAtMs(),
                payment.amountCents(),
                payment.category(),
                payment.merchantLat(),
                payment.merchantLong(),
                features.secondsSinceLast(),
                features.homeDistanceKm(),
                features.lastDistanceKm());
    }

    /** Payments are ordered by time, then by ID. The Python code uses the same rule. */
    boolean isBefore(PaymentReceived payment) {
        return paidAtMs < payment.paidAtMs()
                || (paidAtMs == payment.paidAtMs() && paymentId.compareTo(payment.paymentId()) < 0);
    }
}
