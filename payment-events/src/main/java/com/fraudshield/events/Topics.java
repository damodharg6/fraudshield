package com.fraudshield.events;

/** Topic names, in one place so both services always agree. */
public final class Topics {

    /** The key is the card, so Kafka keeps each card's payments in order. */
    public static final String PAYMENTS = "payments";

    /** Messages that could not be handled, kept for a person to look at. */
    public static final String PAYMENTS_DEAD_LETTER = "payments-dead-letter";

    public static final int PARTITIONS = 6;

    private Topics() {}
}
