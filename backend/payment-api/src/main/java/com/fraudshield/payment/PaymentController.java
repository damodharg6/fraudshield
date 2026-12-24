package com.fraudshield.payment;

import com.fraudshield.payment.PaymentIntake.Result;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class PaymentController {

    record Accepted(String paymentId, String status) {}

    private final PaymentIntake intake;

    PaymentController(PaymentIntake intake) {
        this.intake = intake;
    }

    /** Answers "accepted" at once. The decision follows a moment later in the decision service. */
    @PostMapping("/payments")
    ResponseEntity<Object> receive(@Valid @RequestBody PaymentRequest request) {
        return switch (intake.receive(request)) {
            case Result.ACCEPTED, Result.REPEATED ->
                ResponseEntity.accepted().body(new Accepted(request.paymentId(), "accepted"));
            case Result.DIFFERENT_CONTENT ->
                problem(HttpStatus.CONFLICT, "This payment ID was already used for a different payment");
            case Result.UNKNOWN_CARD -> problem(HttpStatus.UNPROCESSABLE_CONTENT, "This card is not known");
            case Result.UNKNOWN_CATEGORY -> problem(HttpStatus.UNPROCESSABLE_CONTENT, "This category is not known");
            case Result.IN_THE_FUTURE -> problem(HttpStatus.UNPROCESSABLE_CONTENT, "paidAt is in the future");
        };
    }

    private static ResponseEntity<Object> problem(HttpStatus status, String detail) {
        return ResponseEntity.status(status).body(ProblemDetail.forStatusAndDetail(status, detail));
    }
}
