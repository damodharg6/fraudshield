package com.fraudshield.decision;

import java.time.Instant;

/** What a person found out about a payment. */
record Review(Verdict verdict, String reviewer, String note, Instant reviewedAt) {

    enum Verdict {
        FRAUD,
        GENUINE
    }
}
