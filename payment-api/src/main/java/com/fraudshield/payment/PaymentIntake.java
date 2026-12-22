package com.fraudshield.payment;

import com.fraudshield.events.Category;
import com.fraudshield.events.PaymentReceived;
import com.fraudshield.events.Topics;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Objects;
import java.util.Optional;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * Saves a payment and the message about it in one database transaction (the outbox pattern). Either both exist or
 * neither does, so a crash can never leave a saved payment without a message.
 */
@Service
class PaymentIntake {

    enum Result {
        ACCEPTED,
        REPEATED,
        DIFFERENT_CONTENT,
        UNKNOWN_CARD,
        UNKNOWN_CATEGORY,
        IN_THE_FUTURE
    }

    /** Tells the relay that a new message waits. It is sent only after the transaction is saved. */
    record MessageSaved() {}

    private static final Duration CLOCK_DIFFERENCE = Duration.ofMinutes(5);

    private final PaymentStore store;
    private final JsonMapper json;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    PaymentIntake(PaymentStore store, JsonMapper json, ApplicationEventPublisher events, Clock clock) {
        this.store = store;
        this.json = json;
        this.events = events;
        this.clock = clock;
    }

    @Transactional
    Result receive(PaymentRequest request) {
        if (!Category.ALL.contains(request.category())) return Result.UNKNOWN_CATEGORY;
        Instant now = clock.instant().truncatedTo(ChronoUnit.MILLIS);
        Instant paidAt = Objects.requireNonNullElse(request.paidAt(), now).truncatedTo(ChronoUnit.MILLIS);
        if (paidAt.isAfter(now.plus(CLOCK_DIFFERENCE))) return Result.IN_THE_FUTURE;
        Optional<PaymentStore.Home> home = store.findHome(request.cardId());
        if (home.isEmpty()) return Result.UNKNOWN_CARD;

        var payment = new PaymentReceived(
                request.paymentId(),
                request.cardId(),
                paidAt.toEpochMilli(),
                request.amountPaise(),
                request.category(),
                request.merchant(),
                home.get().lat(),
                home.get().longitude(),
                request.merchantLat(),
                request.merchantLong(),
                now.toEpochMilli());
        if (!store.savePayment(payment)) {
            boolean timeWasGiven = request.paidAt() != null;
            return store.isSamePayment(payment, timeWasGiven) ? Result.REPEATED : Result.DIFFERENT_CONTENT;
        }
        store.saveMessage(Topics.PAYMENTS, payment.cardId(), json.writeValueAsString(payment));
        events.publishEvent(new MessageSaved());
        return Result.ACCEPTED;
    }
}
