package com.fraudshield.decision;

/** What the model sees. Names, order and rules must match FEATURES in features.py. */
record Features(
        long amountPaise,
        int category,
        int hourUtc,
        int weekday,
        double homeDistanceKm,
        long secondsSinceLast,
        double lastDistanceKm,
        int payments1h,
        int payments24h,
        long spent24hPaise,
        double meanAmountPaise,
        double amountToMean,
        int categoryPayments,
        double categoryMeanPaise) {

    double[] toArray() {
        return new double[] {
            amountPaise,
            category,
            hourUtc,
            weekday,
            homeDistanceKm,
            secondsSinceLast,
            lastDistanceKm,
            payments1h,
            payments24h,
            spent24hPaise,
            meanAmountPaise,
            amountToMean,
            categoryPayments,
            categoryMeanPaise
        };
    }
}
