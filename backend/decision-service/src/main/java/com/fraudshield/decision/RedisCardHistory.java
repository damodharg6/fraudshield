package com.fraudshield.decision;

import com.fraudshield.events.PaymentReceived;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * One sorted set per card, ordered by the time of the payment. If Redis has nothing for a card, for example after a
 * restart with an empty disk, the history is read from PostgreSQL and saved again.
 */
@Component
class RedisCardHistory implements CardHistory {

    /** A few more than we need, so a payment that arrives late still finds its own 50. */
    private static final int KEEP = FeatureCalculator.HISTORY + 20;

    private static final Duration FORGET_AFTER = Duration.ofDays(120);
    private static final Comparator<PastPayment> OLDEST_FIRST =
            Comparator.comparingLong(PastPayment::paidAtMs).thenComparing(PastPayment::paymentId);

    private final StringRedisTemplate redis;
    private final JsonMapper json;
    private final DecisionStore saved;

    RedisCardHistory(StringRedisTemplate redis, JsonMapper json, DecisionStore saved) {
        this.redis = redis;
        this.json = json;
        this.saved = saved;
    }

    @Override
    public List<PastPayment> before(PaymentReceived payment) {
        String key = key(payment.cardId());
        Collection<String> found = redis.opsForZSet().reverseRangeByScore(key, 0, payment.paidAtMs(), 0, KEEP);
        List<PastPayment> past;
        if (found == null || found.isEmpty()) {
            past = saved.recentPayments(payment.cardId(), KEEP);
            past.forEach(old -> remember(payment.cardId(), old));
        } else {
            past = found.stream().map(text -> json.readValue(text, PastPayment.class)).toList();
        }
        Map<String, PastPayment> unique = new LinkedHashMap<>();
        for (PastPayment old : past) if (old.isBefore(payment)) unique.put(old.paymentId(), old);
        List<PastPayment> ordered = new ArrayList<>(unique.values());
        ordered.sort(OLDEST_FIRST);
        return List.copyOf(ordered.subList(Math.max(0, ordered.size() - FeatureCalculator.HISTORY), ordered.size()));
    }

    @Override
    public void remember(String cardId, PastPayment payment) {
        String key = key(cardId);
        redis.opsForZSet().add(key, json.writeValueAsString(payment), payment.paidAtMs());
        redis.opsForZSet().removeRange(key, 0, -KEEP - 1);
        redis.expire(key, FORGET_AFTER);
    }

    private static String key(String cardId) {
        return "card-history:" + cardId;
    }
}
