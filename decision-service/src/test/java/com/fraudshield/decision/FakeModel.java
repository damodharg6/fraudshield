package com.fraudshield.decision;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/** A small web server in place of the Python model service. A test can make it slow or broken. */
final class FakeModel implements AutoCloseable {

    volatile int status = 200;
    volatile double chance = 0.01;
    volatile long delayMs = 0;
    final AtomicInteger calls = new AtomicInteger();

    private final HttpServer server;

    FakeModel() {
        try {
            server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.createContext("/score", exchange -> {
            calls.incrementAndGet();
            exchange.getRequestBody().readAllBytes();
            try {
                Thread.sleep(delayMs);
            } catch (InterruptedException _) {
                Thread.currentThread().interrupt();
            }
            byte[] body = """
                    {"chance": %s, "reviewFrom": 0.2, "blockFrom": 0.6, "version": "fake-1",
                     "reasons": [{"feature": "amount_paise", "weight": 1.5}]}
                    """.formatted(chance).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
    }

    URI url() {
        return URI.create("http://127.0.0.1:" + server.getAddress().getPort());
    }

    @Override
    public void close() {
        server.stop(0);
    }
}
