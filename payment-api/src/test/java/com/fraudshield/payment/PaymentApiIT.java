package com.fraudshield.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.fraudshield.events.Topics;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.annotation.KafkaListener;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** The whole payment API with a real PostgreSQL and Kafka, the same versions as compose.yaml. */
@Testcontainers
@SpringBootTest(
        webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = {"spring.kafka.consumer.group-id=test", "spring.kafka.consumer.auto-offset-reset=earliest"})
class PaymentApiIT {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:18.7-alpine");

    @Container
    @ServiceConnection
    static final KafkaContainer KAFKA = new KafkaContainer("apache/kafka:4.3.2");

    private static final HttpClient HTTP = HttpClient.newHttpClient();
    private static final List<ConsumerRecord<String, String>> RECEIVED =
            Collections.synchronizedList(new ArrayList<>());

    @LocalServerPort
    int port;

    @Autowired
    JdbcClient database;

    @TestConfiguration
    static class Listener {
        @KafkaListener(topics = Topics.PAYMENTS)
        void receive(ConsumerRecord<String, String> message) {
            RECEIVED.add(message);
        }
    }

    @Test
    void healthShowsEveryPartIsUp() throws Exception {
        var request = HttpRequest.newBuilder(uri("/actuator/health")).build();
        var response = HTTP.send(request, BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.body())
                .contains("\"db\":{\"status\":\"UP\"}")
                .contains("\"kafka\":{\"status\":\"UP\"}");
    }

    @Test
    void fiftySendsAtTheSameTimeSaveOnePaymentAndOneMessage() throws Exception {
        String id = UUID.randomUUID().toString();
        List<Callable<Integer>> sends =
                Collections.nCopies(50, () -> send(payment(id, 1250)).statusCode());
        try (var together = Executors.newVirtualThreadPerTaskExecutor()) {
            for (var answer : together.invokeAll(sends)) assertThat(answer.get()).isEqualTo(202);
        }
        assertThat(savedPayments(id)).isEqualTo(1);
        // A later payment of the same card arrives after every message of the first one.
        String later = UUID.randomUUID().toString();
        send(payment(later, 99));
        await().untilAsserted(() -> assertThat(messages(later)).hasSize(1));
        assertThat(messages(id)).hasSize(1).allSatisfy(m -> assertThat(m.key()).isEqualTo("card-0001"));
    }

    @Test
    void theSameIdForADifferentPaymentIsRefused() throws Exception {
        String id = UUID.randomUUID().toString();
        assertThat(send(payment(id, 1250)).statusCode()).isEqualTo(202);
        assertThat(send(payment(id, 9999)).statusCode()).isEqualTo(409);
        assertThat(savedPayments(id)).isEqualTo(1);
    }

    @ParameterizedTest
    @CsvSource({
        "1250, 0, 400", // no money
        "1250, -5, 400",
        "1250, 12.5, 400", // cents are whole
        "card-0001, card-9999, 422", // unknown card
        "home, casino, 422", // unknown category
    })
    void wrongPaymentsAreRefusedAndNotSaved(String part, String wrong, int status) throws Exception {
        String id = UUID.randomUUID().toString();
        assertThat(send(payment(id, 1250).replace(part, wrong)).statusCode()).isEqualTo(status);
        assertThat(savedPayments(id)).isZero();
    }

    @Test
    void paymentsAreAcceptedWhileKafkaIsDownAndSentLater() throws Exception {
        String id = UUID.randomUUID().toString();
        var docker = KAFKA.getDockerClient();
        docker.pauseContainerCmd(KAFKA.getContainerId()).exec();
        try {
            assertThat(send(payment(id, 700)).statusCode()).isEqualTo(202);
            assertThat(waitingMessages()).isPositive();
            assertThat(messages(id)).isEmpty();
        } finally {
            docker.unpauseContainerCmd(KAFKA.getContainerId()).exec();
        }
        await().atMost(Duration.ofSeconds(60)).untilAsserted(() -> {
            assertThat(messages(id)).isNotEmpty();
            assertThat(waitingMessages()).isZero();
        });
    }

    private HttpResponse<String> send(String body) throws Exception {
        var request = HttpRequest.newBuilder(uri("/payments"))
                .header("Content-Type", "application/json")
                .POST(BodyPublishers.ofString(body))
                .build();
        return HTTP.send(request, BodyHandlers.ofString());
    }

    private static String payment(String id, long cents) {
        return """
                {"paymentId": "%s", "cardId": "card-0001", "amountCents": %d, "category": "home",
                 "merchant": "Corner Shop", "merchantLat": 40.5, "merchantLong": -73.5}
                """.formatted(id, cents);
    }

    private static List<ConsumerRecord<String, String>> messages(String paymentId) {
        return List.copyOf(RECEIVED).stream().filter(m -> m.value().contains(paymentId)).toList();
    }

    private int savedPayments(String id) {
        return count("SELECT count(*) FROM payment WHERE payment_id = '" + id + "'");
    }

    private int waitingMessages() {
        return count("SELECT count(*) FROM outbox");
    }

    private int count(String sql) {
        return database.sql(sql).query(Integer.class).single();
    }

    private URI uri(String path) {
        return URI.create("http://127.0.0.1:" + port + path);
    }
}
