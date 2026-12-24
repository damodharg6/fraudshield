package com.fraudshield.decision;

import java.net.URI;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** @param timeout how long a payment may wait for the model before the rules decide */
@ConfigurationProperties("model")
record ModelSettings(URI url, Duration timeout) {}
