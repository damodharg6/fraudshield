package com.fraudshield.decision;

import com.fraudshield.events.PaymentReceived;
import java.util.List;

/** Judges one payment. The model and the simple rules are two versions of the same idea. */
interface Scorer {

    Score score(PaymentReceived payment, Features features, List<PastPayment> history);
}
