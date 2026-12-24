package com.fraudshield.payment;

import com.fraudshield.events.PaymentReceived;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** All SQL of the payment API. */
@Repository
class PaymentStore {

    record Home(double lat, double longitude) {}

    record Message(long id, String topic, String key, String body) {}

    private final JdbcClient database;

    PaymentStore(JdbcClient database) {
        this.database = database;
    }

    Optional<Home> findHome(String cardId) {
        return database.sql("SELECT home_lat, home_long FROM card WHERE card_id = ?")
                .param(cardId)
                .query((row, _) -> new Home(row.getDouble(1), row.getDouble(2)))
                .optional();
    }

    /** False if a payment with this ID already exists. The database decides, so two requests cannot both win. */
    boolean savePayment(PaymentReceived p) {
        return database.sql("""
                        INSERT INTO payment (payment_id, card_id, paid_at, amount_paise, category, merchant,
                                             merchant_lat, merchant_long, received_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (payment_id) DO NOTHING
                        """)
                        .params(p.paymentId(), p.cardId(), time(p.paidAtMs()), p.amountPaise(), p.category(), p.merchant())
                        .params(p.merchantLat(), p.merchantLong(), time(p.receivedAtMs()))
                        .update()
                == 1;
    }

    boolean isSamePayment(PaymentReceived p, boolean compareTime) {
        return database.sql("""
                        SELECT count(*) FROM payment
                        WHERE payment_id = ? AND card_id = ? AND amount_paise = ? AND category = ? AND merchant = ?
                          AND merchant_lat = ? AND merchant_long = ? AND (paid_at = ? OR NOT ?)
                        """)
                        .params(p.paymentId(), p.cardId(), p.amountPaise(), p.category(), p.merchant())
                        .params(p.merchantLat(), p.merchantLong(), time(p.paidAtMs()), compareTime)
                        .query(Integer.class)
                        .single()
                == 1;
    }

    void saveMessage(String topic, String key, String body) {
        database.sql("INSERT INTO outbox (topic, message_key, body) VALUES (?, ?, ?)")
                .params(topic, key, body)
                .update();
    }

    /** Only one relay may work at a time, or two of them could mix up the order of a card's payments. */
    boolean becomeTheOnlyRelay() {
        return database.sql("SELECT pg_try_advisory_xact_lock(7203)").query(Boolean.class).single();
    }

    List<Message> oldestMessages(int limit) {
        return database.sql("SELECT id, topic, message_key, body FROM outbox ORDER BY id LIMIT ?")
                .param(limit)
                .query((row, _) -> new Message(row.getLong(1), row.getString(2), row.getString(3), row.getString(4)))
                .list();
    }

    void deleteMessages(List<Long> ids) {
        database.sql("DELETE FROM outbox WHERE id IN (:ids)").param("ids", ids).update();
    }

    private static Timestamp time(long milliseconds) {
        return Timestamp.from(Instant.ofEpochMilli(milliseconds));
    }
}
