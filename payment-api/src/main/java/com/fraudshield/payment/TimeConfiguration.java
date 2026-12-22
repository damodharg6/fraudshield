package com.fraudshield.payment;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class TimeConfiguration {

    /** Code asks this clock for the time, so a test can choose it. */
    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }
}
