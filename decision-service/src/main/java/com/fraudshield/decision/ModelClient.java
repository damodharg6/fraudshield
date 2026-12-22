package com.fraudshield.decision;

import com.fraudshield.decision.Score.Outcome;
import com.fraudshield.decision.Score.Reason;
import com.fraudshield.events.PaymentReceived;
import java.io.IOException;
import java.io.InterruptedIOException;
import java.io.UncheckedIOException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Asks the Python model service for a score. Every problem becomes an exception, so the caller can use rules. */
@Component
class ModelClient implements Scorer {

    record Request(double[] features, List<PastPayment> history) {}

    record Response(double chance, double reviewFrom, double blockFrom, String version, List<Reason> reasons) {}

    private final HttpClient http;
    private final ModelSettings settings;
    private final JsonMapper json;

    ModelClient(ModelSettings settings, JsonMapper json) {
        this.settings = settings;
        this.json = json;
        this.http = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(settings.timeout())
                .build();
    }

    @Override
    public Score score(PaymentReceived payment, Features features, List<PastPayment> history) {
        HttpRequest request = HttpRequest.newBuilder(settings.url().resolve("/score"))
                .timeout(settings.timeout())
                .header("Content-Type", "application/json")
                .POST(BodyPublishers.ofByteArray(json.writeValueAsBytes(new Request(features.toArray(), history))))
                .build();
        HttpResponse<byte[]> answer = send(request);
        if (answer.statusCode() != 200) throw new IllegalStateException("Model service said " + answer.statusCode());
        Response response = json.readValue(answer.body(), Response.class);
        if (!(response.chance() >= 0 && response.chance() <= 1))
            throw new IllegalStateException("Not a chance: " + response.chance());
        return new Score(outcome(response), response.chance(), response.version(), response.reasons());
    }

    private static Outcome outcome(Response response) {
        if (response.chance() >= response.blockFrom()) return Outcome.BLOCK;
        if (response.chance() >= response.reviewFrom()) return Outcome.REVIEW;
        return Outcome.APPROVE;
    }

    private HttpResponse<byte[]> send(HttpRequest request) {
        try {
            return http.send(request, BodyHandlers.ofByteArray());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new UncheckedIOException(new InterruptedIOException(e.getMessage()));
        }
    }
}
