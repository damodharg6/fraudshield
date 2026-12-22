package com.fraudshield.payment;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.time.Instant;

/** What a shop sends. `paidAt` is optional: without it, the payment happens now. */
record PaymentRequest(
        @NotNull @Pattern(regexp = "[A-Za-z0-9-]{1,64}") String paymentId,
        @NotBlank @Size(max = 32) String cardId,
        @NotNull @Positive @Max(100_000_000_00L) Long amountCents,
        @NotBlank String category,
        @NotBlank @Size(max = 120) String merchant,
        @NotNull @DecimalMin("-90") @DecimalMax("90") Double merchantLat,
        @NotNull @DecimalMin("-180") @DecimalMax("180") Double merchantLong,
        Instant paidAt) {}
