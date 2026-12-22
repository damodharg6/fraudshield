package com.fraudshield.decision;

import com.fraudshield.decision.Review.Verdict;
import java.sql.Timestamp;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** All SQL for the review screen. */
@Repository
class ReviewStore {

    /** Which decisions the screen asks for. */
    enum Show {
        WAITING("d.outcome = 'REVIEW' AND r.payment_id IS NULL"),
        BLOCKED("d.outcome = 'BLOCK'"),
        ALL("true");

        private final String condition;

        Show(String condition) {
            this.condition = condition;
        }
    }

    /** @param review null while nobody has looked at it */
    record Item(Decision decision, Review review) {}

    /** The numbers at the top of the screen, for the last hour. Times are from "received" to "decided". */
    record Summary(int decided, int approved, int review, int blocked, int byRules, int waiting, Double medianMs, Double p99Ms) {}

    private static final String FIND = """
            SELECT d.*, r.verdict, r.reviewer, r.note, r.reviewed_at
            FROM decision d LEFT JOIN review r USING (payment_id)
            """;

    private final JdbcClient database;
    private final DecisionStore decisions;

    ReviewStore(JdbcClient database, DecisionStore decisions) {
        this.database = database;
        this.decisions = decisions;
    }

    List<Item> newest(Show show, int limit) {
        return query(FIND + " WHERE " + show.condition + " ORDER BY d.decided_at DESC LIMIT ?", limit);
    }

    Optional<Item> find(String paymentId) {
        return query(FIND + " WHERE d.payment_id = ?", paymentId).stream().findFirst();
    }

    /** The card's payments before this one, newest first. */
    List<Item> before(String paymentId, int limit) {
        return query(FIND + """
                 JOIN decision this ON this.payment_id = ?
                 WHERE d.card_id = this.card_id AND (d.paid_at, d.payment_id) < (this.paid_at, this.payment_id)
                 ORDER BY d.paid_at DESC, d.payment_id DESC LIMIT ?
                """, paymentId, limit);
    }

    /** False if somebody already answered. */
    boolean save(String paymentId, Review review) {
        return database.sql("""
                        INSERT INTO review (payment_id, verdict, reviewer, note, reviewed_at) VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT (payment_id) DO NOTHING
                        """)
                        .params(paymentId, review.verdict().name(), review.reviewer(), review.note())
                        .param(Timestamp.from(review.reviewedAt()))
                        .update()
                == 1;
    }

    Summary lastHour() {
        return database.sql("""
                        SELECT count(*) AS decided,
                               count(*) FILTER (WHERE outcome = 'APPROVE') AS approved,
                               count(*) FILTER (WHERE outcome = 'REVIEW') AS review,
                               count(*) FILTER (WHERE outcome = 'BLOCK') AS blocked,
                               count(*) FILTER (WHERE chance IS NULL) AS by_rules,
                               (SELECT count(*) FROM decision d LEFT JOIN review r USING (payment_id)
                                WHERE d.outcome = 'REVIEW' AND r.payment_id IS NULL) AS waiting,
                               1000 * percentile_cont(0.5) WITHIN GROUP
                                   (ORDER BY extract(epoch FROM decided_at - received_at)::float8) AS median_ms,
                               1000 * percentile_cont(0.99) WITHIN GROUP
                                   (ORDER BY extract(epoch FROM decided_at - received_at)::float8) AS p99_ms
                        FROM decision WHERE decided_at > now() - interval '1 hour'
                        """).query(Summary.class).single();
    }

    private List<Item> query(String sql, Object... values) {
        return database.sql(sql)
                .params(values)
                .query((row, _) -> {
                    String verdict = row.getString("verdict");
                    Review review = verdict == null
                            ? null
                            : new Review(
                                    Verdict.valueOf(verdict),
                                    row.getString("reviewer"),
                                    row.getString("note"),
                                    row.getTimestamp("reviewed_at").toInstant());
                    return new Item(decisions.toDecision(row), review);
                })
                .list();
    }
}
