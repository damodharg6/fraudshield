package com.fraudshield.decision;

import com.fraudshield.events.PaymentReceived;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;

/** 600 simulated payments of three cards, with the features that the Python training code gave them. */
record Examples(PaymentReceived payment, double[] expected) {

    static final List<String> NAMES = List.of(
            "amount_paise",
            "category",
            "hour_utc",
            "weekday",
            "home_distance_km",
            "seconds_since_last",
            "last_distance_km",
            "payments_1h",
            "payments_24h",
            "spent_24h_paise",
            "mean_amount_paise",
            "amount_to_mean",
            "category_payments",
            "category_mean_paise");

    static List<Examples> read() {
        try (var file = Examples.class.getResourceAsStream("/feature-examples.csv")) {
            List<String> lines =
                    new String(file.readAllBytes(), StandardCharsets.UTF_8).lines().toList();
            if (!lines.getFirst().endsWith(String.join(",", NAMES)))
                throw new IllegalStateException("The features in the file have another order");
            return lines.stream().skip(1).map(Examples::parse).toList();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Examples parse(String line) {
        String[] part = line.split(",");
        double[] numbers =
                Arrays.stream(part, 5, part.length).mapToDouble(Double::parseDouble).toArray();
        var payment = new PaymentReceived(
                part[0],
                "example-" + part[1],
                Long.parseLong(part[2]),
                Long.parseLong(part[3]),
                part[4],
                "Shop",
                numbers[0],
                numbers[1],
                numbers[2],
                numbers[3],
                Long.parseLong(part[2]));
        return new Examples(payment, Arrays.copyOfRange(numbers, 4, numbers.length));
    }
}
