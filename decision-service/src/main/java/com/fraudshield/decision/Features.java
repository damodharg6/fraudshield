package com.fraudshield.decision;

/** What the model sees. Names, order and rules must match FEATURES in features.py. */
record Features(
        long amountCents,
        int category,
        int hourUtc,
        int weekday,
        double homeDistanceKm,
        long secondsSinceLast,
        double lastDistanceKm,
        int payments1h,
        int payments24h,
        long spent24hCents,
        double meanAmountCents,
        double amountToMean,
        int categoryPayments,
        double categoryMeanCents) {

    double[] toArray() {
        return new double[] {
            amountCents,
            category,
            hourUtc,
            weekday,
            homeDistanceKm,
            secondsSinceLast,
            lastDistanceKm,
            payments1h,
            payments24h,
            spent24hCents,
            meanAmountCents,
            amountToMean,
            categoryPayments,
            categoryMeanCents
        };
    }
}
