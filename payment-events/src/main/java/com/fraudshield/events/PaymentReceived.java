package com.fraudshield.events;

/**
 * The message on the "payments" topic. It carries everything a decision needs, so the decision service never has
 * to ask the payment API. Money is whole cents, never a decimal number.
 */
public record PaymentReceived(
        String paymentId,
        String cardId,
        long paidAtMs,
        long amountCents,
        String category,
        String merchant,
        double homeLat,
        double homeLong,
        double merchantLat,
        double merchantLong,
        long receivedAtMs) {}
