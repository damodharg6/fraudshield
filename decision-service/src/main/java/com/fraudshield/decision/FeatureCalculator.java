package com.fraudshield.decision;

import com.fraudshield.events.Category;
import com.fraudshield.events.PaymentReceived;
import java.util.List;

/**
 * Works out the features from a payment and the card's earlier payments. It has no database and no clock, so the
 * same input always gives the same output. FeatureParityTest compares it with the Python version.
 */
final class FeatureCalculator {

    static final int HISTORY = 50;

    private static final long HOUR_MS = 3_600_000;
    private static final long DAY_MS = 24 * HOUR_MS;
    private static final double EARTH_RADIUS_KM = 6371.0;

    private FeatureCalculator() {}

    /** @param history the earlier payments of this card, oldest first, at most {@link #HISTORY} */
    static Features calculate(PaymentReceived now, List<PastPayment> history) {
        if (history.size() > HISTORY) throw new IllegalArgumentException("Too much history: " + history.size());
        long at = now.paidAtMs();
        int lastHour = 0;
        int lastDay = 0;
        int sameCategory = 0;
        long spentLastDay = 0;
        long spent = 0;
        long spentInCategory = 0;
        for (PastPayment past : history) {
            spent += past.amountCents();
            if (past.paidAtMs() >= at - HOUR_MS) lastHour++;
            if (past.paidAtMs() >= at - DAY_MS) {
                lastDay++;
                spentLastDay += past.amountCents();
            }
            if (past.category().equals(now.category())) {
                sameCategory++;
                spentInCategory += past.amountCents();
            }
        }
        PastPayment last = history.isEmpty() ? null : history.getLast();
        double mean = last == null ? -1 : (double) spent / history.size();
        return new Features(
                now.amountCents(),
                Category.ALL.indexOf(now.category()),
                (int) Math.floorMod(Math.floorDiv(at, HOUR_MS), 24L),
                (int) Math.floorMod(Math.floorDiv(at, DAY_MS) + 3, 7L), // 1 January 1970 was a Thursday
                distanceKm(now.homeLat(), now.homeLong(), now.merchantLat(), now.merchantLong()),
                last == null ? -1 : (at - last.paidAtMs()) / 1000,
                last == null
                        ? -1
                        : distanceKm(last.merchantLat(), last.merchantLong(), now.merchantLat(), now.merchantLong()),
                lastHour,
                lastDay,
                spentLastDay,
                mean,
                last == null ? -1 : now.amountCents() / Math.max(mean, 1),
                sameCategory,
                sameCategory == 0 ? -1 : (double) spentInCategory / sameCategory);
    }

    /** Shortest way over the earth's surface (haversine). */
    static double distanceKm(double lat1, double long1, double lat2, double long2) {
        double phi1 = Math.toRadians(lat1);
        double phi2 = Math.toRadians(lat2);
        double a = square(Math.sin((phi2 - phi1) / 2))
                + Math.cos(phi1) * Math.cos(phi2) * square(Math.sin(Math.toRadians(long2 - long1) / 2));
        return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(a, 1)));
    }

    private static double square(double value) {
        return value * value;
    }
}
