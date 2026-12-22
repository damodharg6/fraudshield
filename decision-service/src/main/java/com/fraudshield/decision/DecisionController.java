package com.fraudshield.decision;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
class DecisionController {

    private final DecisionStore store;

    DecisionController(DecisionStore store) {
        this.store = store;
    }

    /** 404 means "not decided yet" or "unknown payment". */
    @GetMapping("/decisions/{paymentId}")
    ResponseEntity<Decision> find(@PathVariable String paymentId) {
        return ResponseEntity.of(store.find(paymentId));
    }
}
