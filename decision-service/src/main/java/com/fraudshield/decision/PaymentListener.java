package com.fraudshield.decision;

import com.fraudshield.events.Category;
import com.fraudshield.events.PaymentReceived;
import com.fraudshield.events.Topics;
import org.apache.kafka.common.TopicPartition;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.ConsumerRecordRecoverer;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.stereotype.Component;
import org.springframework.util.backoff.ExponentialBackOff;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

@Component
class PaymentListener {

    /** The message itself is wrong, so trying again cannot help. */
    static final class BrokenMessageException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        BrokenMessageException(String reason, Throwable cause) {
            super(reason, cause);
        }
    }

    private final DecisionMaker decisions;
    private final JsonMapper json;

    PaymentListener(DecisionMaker decisions, JsonMapper json) {
        this.decisions = decisions;
        this.json = json;
    }

    @KafkaListener(topics = Topics.PAYMENTS)
    void receive(String message) {
        decisions.decide(read(message));
    }

    private PaymentReceived read(String message) {
        PaymentReceived payment;
        try {
            payment = json.readValue(message, PaymentReceived.class);
        } catch (JacksonException e) {
            throw new BrokenMessageException("This message is not a payment", e);
        }
        if (payment == null
                || payment.paymentId() == null
                || payment.cardId() == null
                || payment.merchant() == null
                || payment.amountPaise() <= 0
                || !Category.ALL.contains(payment.category()))
            throw new BrokenMessageException("This payment is not complete", null);
        return payment;
    }

    @Configuration
    static class Errors {

        /**
         * A broken message goes to the dead-letter topic at once. For other errors, for example a database that is
         * restarting, we wait and try again for a minute first.
         */
        @Bean
        DefaultErrorHandler errorHandler(KafkaTemplate<String, String> kafka, DecisionMetrics metrics) {
            var backOff = new ExponentialBackOff(200, 2);
            backOff.setMaxInterval(10_000);
            backOff.setMaxElapsedTime(60_000);
            var recoverer = new DeadLetterPublishingRecoverer(
                    kafka, (_, _) -> new TopicPartition(Topics.PAYMENTS_DEAD_LETTER, 0));
            ConsumerRecordRecoverer countAndPutAside = (message, problem) -> {
                recoverer.accept(message, problem);
                metrics.putAside();
            };
            var handler = new DefaultErrorHandler(countAndPutAside, backOff);
            handler.addNotRetryableExceptions(BrokenMessageException.class);
            return handler;
        }
    }
}
