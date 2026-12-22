package com.fraudshield.decision;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

import com.fraudshield.decision.Score.Outcome;
import com.fraudshield.events.PaymentReceived;
import com.fraudshield.events.Topics;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.json.JsonMapper;

/** The whole decision service with a real PostgreSQL, Redis and Kafka. Only the model is a fake. */
@Testcontainers
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class DecisionServiceIT {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:18.7-alpine");

    @Container
    @ServiceConnection(name = "redis")
    static final GenericContainer<?> REDIS = new GenericContainer<>("redis:8.10.5-alpine").withExposedPorts(6379);

    @Container
    @ServiceConnection
    static final KafkaContainer KAFKA = new KafkaContainer("apache/kafka:4.3.2");

    static final FakeModel MODEL = new FakeModel();
    static final List<String> DEAD_LETTERS = Collections.synchronizedList(new ArrayList<>());

    @DynamicPropertySource
    static void useTheFakeModel(DynamicPropertyRegistry settings) {
        settings.add("model.url", MODEL::url);
        settings.add("model.timeout", () -> "2s"); // a busy test computer is not a broken model
    }

    @TestConfiguration
    static class Listener {
        @KafkaListener(topics = Topics.PAYMENTS_DEAD_LETTER, groupId = "test")
        void receive(String message) {
            DEAD_LETTERS.add(message);
        }
    }

    @LocalServerPort
    int port;

    @Autowired
    KafkaTemplate<String, String> kafka;

    @Autowired
    StringRedisTemplate redis;

    @Autowired
    JdbcClient database;

    @Autowired
    DecisionStore decisions;

    @Autowired
    JsonMapper json;

    @BeforeEach
    void healthyModel() {
        MODEL.status = 200;
        MODEL.chance = 0.01;
    }

    @AfterAll
    static void stop() {
        MODEL.close();
    }

    @Test
    void healthShowsEveryPartIsUp() throws Exception {
        assertThat(get("/actuator/health"))
                .contains("\"db\":{\"status\":\"UP\"}")
                .contains("\"redis\":{\"status\":\"UP\"}")
                .contains("\"kafka\":{\"status\":\"UP\"}");
    }

    @Test
    void theSameMessageFiftyTimesGivesOneDecision() {
        String card = newCard();
        PaymentReceived payment = payment(card, 1);
        int callsBefore = MODEL.calls.get();
        for (int i = 0; i < 50; i++) send(payment);
        // Kafka keeps the order of a card, so when the next payment is decided, all 50 were handled.
        PaymentReceived next = payment(card, 2);
        send(next);
        Decision decision = waitFor(next);

        assertThat(count("SELECT count(*) FROM decision WHERE card_id = '" + card + "'")).isEqualTo(2);
        assertThat(MODEL.calls.get() - callsBefore).isEqualTo(2);
        // The 50 copies count as one earlier payment, not as 50 quick ones.
        assertThat(decision.features().payments1h()).isEqualTo(1);
    }

    @Test
    void aBrokenMessageIsPutAsideAndTheNextPaymentIsDecided() {
        String card = newCard();
        String broken = "{\"paymentId\": \"" + UUID.randomUUID() + "\", \"amountCents\": -1}";
        kafka.send(Topics.PAYMENTS, card, broken).join();
        PaymentReceived good = payment(card, 1);
        send(good);
        assertThat(waitFor(good).outcome()).isEqualTo(Outcome.APPROVE);
        await().untilAsserted(() -> assertThat(DEAD_LETTERS).contains(broken));
    }

    @Test
    void theRulesDecideWhileTheModelIsDown() throws Exception {
        MODEL.status = 503;
        PaymentReceived duringProblem = payment(newCard(), 1);
        send(duringProblem);
        Decision byRules = waitFor(duringProblem);
        assertThat(byRules.version()).isEqualTo(FallbackRules.VERSION);
        assertThat(byRules.chance()).isNull();

        MODEL.status = 200;
        MODEL.chance = 0.97;
        PaymentReceived afterwards = payment(newCard(), 1);
        send(afterwards);
        Decision byModel = waitFor(afterwards);
        assertThat(byModel.outcome()).isEqualTo(Outcome.BLOCK);
        assertThat(get("/decisions/" + afterwards.paymentId())).contains("\"BLOCK\"", "0.97", "amount_cents");
    }

    @Test
    void aPersonAnswersOnceAndTheAuditTrailCannotBeChanged() throws Exception {
        MODEL.chance = 0.3;
        String card = newCard();
        PaymentReceived first = payment(card, 1);
        PaymentReceived second = payment(card, 2);
        send(first);
        send(second);
        waitFor(second);
        assertThat(get("/decisions?show=waiting")).contains(first.paymentId(), second.paymentId());
        assertThat(get("/decisions/" + second.paymentId() + "/before"))
                .contains(first.paymentId())
                .doesNotContain(second.paymentId());

        String answer = "{\"verdict\": \"FRAUD\", \"reviewer\": \"Asha\", \"note\": \"Owner did not pay this\"}";
        String path = "/decisions/" + first.paymentId() + "/review";
        assertThat(post(path, answer)).isEqualTo(200);
        assertThat(post(path, answer.replace("FRAUD", "GENUINE"))).isEqualTo(409);
        assertThat(post(path, answer.replace("FRAUD", "MAYBE"))).isEqualTo(400);
        assertThat(get("/decisions?show=waiting")).doesNotContain(first.paymentId()).contains(second.paymentId());
        assertThat(get("/decisions/" + first.paymentId())).contains("\"FRAUD\"", "Asha");
        assertThat(get("/summary")).contains("\"medianMs\"", "\"waiting\"");

        for (String change : List.of("UPDATE decision SET outcome = 'APPROVE'", "DELETE FROM review"))
            assertThatThrownBy(() -> database.sql(change).update()).hasMessageContaining("audit trail");
    }

    /** The most important test: the live way (Kafka, Redis, Java) gives the features of the training way (Python). */
    @Test
    void liveFeaturesAreTheSameAsInTrainingEvenAfterRedisForgetsEverything() {
        List<Examples> examples = Examples.read();
        // The first 100 payments of each card, then an empty Redis, then the other 100.
        for (int part = 0; part < 2; part++) {
            int from = part * 100;
            List<Examples> now = new ArrayList<>();
            for (int i = 0; i < examples.size(); i++) if (i % 200 / 100 == part) now.add(examples.get(i));
            now.forEach(example -> send(example.payment()));
            for (int card = 0; card < 3; card++) waitFor(examples.get(card * 200 + from + 99).payment());
            redis.delete(redis.keys("card-history:example-*"));
        }
        for (Examples example : examples)
            FeatureParityTest.assertSame(
                    decisions.find(example.payment().paymentId()).orElseThrow().features(), example);
    }

    private void send(PaymentReceived payment) {
        kafka.send(Topics.PAYMENTS, payment.cardId(), json.writeValueAsString(payment));
    }

    private Decision waitFor(PaymentReceived payment) {
        return await().atMost(Duration.ofSeconds(60))
                .until(() -> decisions.find(payment.paymentId()), Optional::isPresent)
                .orElseThrow();
    }

    private String get(String path) throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                    .build();
            var response = client.send(request, BodyHandlers.ofString());
            assertThat(response.statusCode()).isEqualTo(200);
            return response.body();
        }
    }

    private int post(String path, String body) throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                    .header("Content-Type", "application/json")
                    .POST(BodyPublishers.ofString(body))
                    .build();
            return client.send(request, BodyHandlers.discarding()).statusCode();
        }
    }

    private int count(String sql) {
        return database.sql(sql).query(Integer.class).single();
    }

    private static String newCard() {
        return "test-" + UUID.randomUUID().toString().substring(0, 8);
    }

    private static PaymentReceived payment(String card, int minute) {
        long at = 1_765_800_000_000L + minute * 60_000L;
        return new PaymentReceived(
                UUID.randomUUID().toString(), card, at, 25_00, "home", "Shop", 40, -73, 40.1, -73.1, at);
    }
}
