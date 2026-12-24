package com.fraudshield.decision;

import com.fraudshield.events.PaymentReceived;
import java.util.List;

/** Remembers each card's recent payments. */
interface CardHistory {

    /** The card's last {@link FeatureCalculator#HISTORY} payments before this one, oldest first. */
    List<PastPayment> before(PaymentReceived payment);

    /** Safe to call twice with the same payment. */
    void remember(String cardId, PastPayment payment);
}
