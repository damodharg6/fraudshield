package com.fraudshield.decision;

import com.fraudshield.decision.Score.Outcome;
import com.fraudshield.decision.Score.Reason;
import com.fraudshield.events.PaymentReceived;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** All SQL about decisions. */
@Repository
class DecisionStore {

    private static final TypeReference<List<Reason>> REASONS = new TypeReference<>() {};

    private final JdbcClient database;
    private final JsonMapper json;

    DecisionStore(JdbcClient database, JsonMapper json) {
        this.database = database;
        this.json = json;
    }

    boolean exists(String paymentId) {
        return database.sql("SELECT EXISTS (SELECT 1 FROM decision WHERE payment_id = ?)")
                .param(paymentId)
                .query(Boolean.class)
                .single();
    }

    /** False if this payment already has a decision. The first decision always stays. */
    boolean save(PaymentReceived payment, Features features, Score score, Instant decidedAt) {
        return database.sql("""
                        INSERT INTO decision (payment_id, card_id, paid_at, amount_cents, category, merchant,
                                              merchant_lat, merchant_long, outcome, chance, version, reasons, features,
                                              received_at, decided_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?, ?)
                        ON CONFLICT (payment_id) DO NOTHING
                        """)
                        .params(payment.paymentId(), payment.cardId(), time(payment.paidAtMs()), payment.amountCents())
                        .params(payment.category(), payment.merchant(), payment.merchantLat(), payment.merchantLong())
                        .params(score.outcome().name(), score.chance(), score.version())
                        .params(json.writeValueAsString(score.reasons()), json.writeValueAsString(features))
                        .params(time(payment.receivedAtMs()), Timestamp.from(decidedAt))
                        .update()
                == 1;
    }

    Optional<Decision> find(String paymentId) {
        return database.sql("SELECT * FROM decision WHERE payment_id = ?")
                .param(paymentId)
                .query((row, _) -> toDecision(row))
                .optional();
    }

    /** The newest payments of a card, to fill an empty memory. */
    List<PastPayment> recentPayments(String cardId, int limit) {
        return database.sql("""
                        SELECT payment_id, paid_at, amount_cents, category, merchant_lat, merchant_long,
                               (features ->> 'secondsSinceLast')::bigint, (features ->> 'homeDistanceKm')::float8,
                               (features ->> 'lastDistanceKm')::float8
                        FROM decision WHERE card_id = ? ORDER BY paid_at DESC, payment_id DESC LIMIT ?
                        """)
                .params(cardId, limit)
                .query((row, _) -> new PastPayment(
                        row.getString(1),
                        row.getTimestamp(2).getTime(),
                        row.getLong(3),
                        row.getString(4),
                        row.getDouble(5),
                        row.getDouble(6),
                        row.getLong(7),
                        row.getDouble(8),
                        row.getDouble(9)))
                .list();
    }

    private Decision toDecision(ResultSet row) throws SQLException {
        return new Decision(
                row.getString("payment_id"),
                row.getString("card_id"),
                row.getTimestamp("paid_at").toInstant(),
                row.getLong("amount_cents"),
                row.getString("category"),
                row.getString("merchant"),
                Outcome.valueOf(row.getString("outcome")),
                row.getObject("chance", Double.class),
                row.getString("version"),
                json.readValue(row.getString("reasons"), REASONS),
                json.readValue(row.getString("features"), Features.class),
                row.getTimestamp("received_at").toInstant(),
                row.getTimestamp("decided_at").toInstant());
    }

    private static Timestamp time(long milliseconds) {
        return Timestamp.from(Instant.ofEpochMilli(milliseconds));
    }
}
