package com.fraudshield.events;

import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.core.KafkaAdmin;

/** What both services need from Kafka: the topic, which is made at the start if it is missing, and a health check. */
@Configuration
public class KafkaSetup {

    @Bean
    NewTopic paymentsTopic() {
        return TopicBuilder.name(Topics.PAYMENTS).partitions(Topics.PARTITIONS).build();
    }

    /** Spring uses the bean's name without "HealthIndicator", so the health page says "kafka". */
    @Bean
    KafkaHealthIndicator kafkaHealthIndicator(KafkaAdmin admin) {
        return new KafkaHealthIndicator(admin);
    }
}
