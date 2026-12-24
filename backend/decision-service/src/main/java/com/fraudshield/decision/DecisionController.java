package com.fraudshield.decision;

import com.fraudshield.decision.Review.Verdict;
import com.fraudshield.decision.ReviewStore.Item;
import com.fraudshield.decision.ReviewStore.Show;
import com.fraudshield.decision.ReviewStore.Summary;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class DecisionController {

    record ReviewRequest(@NotNull Verdict verdict, @NotBlank @Size(max = 60) String reviewer, @Size(max = 500) String note) {}

    private final ReviewStore store;
    private final Clock clock;

    DecisionController(ReviewStore store, Clock clock) {
        this.store = store;
        this.clock = clock;
    }

    @GetMapping("/decisions")
    List<Item> newest(
            @RequestParam(defaultValue = "all") @Pattern(regexp = "waiting|blocked|all") String show,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit) {
        return store.newest(Show.valueOf(show.toUpperCase(Locale.ROOT)), limit);
    }

    /** 404 means "not decided yet" or "unknown payment". */
    @GetMapping("/decisions/{paymentId}")
    ResponseEntity<Item> find(@PathVariable String paymentId) {
        return ResponseEntity.of(store.find(paymentId));
    }

    @GetMapping("/decisions/{paymentId}/before")
    List<Item> before(@PathVariable String paymentId) {
        return store.before(paymentId, FeatureCalculator.HISTORY);
    }

    @GetMapping("/summary")
    Summary summary() {
        return store.lastHour();
    }

    @PostMapping("/decisions/{paymentId}/review")
    ResponseEntity<Object> review(@PathVariable String paymentId, @Valid @RequestBody ReviewRequest request) {
        if (store.find(paymentId).isEmpty()) return ResponseEntity.notFound().build();
        var review = new Review(
                request.verdict(), request.reviewer(), Objects.requireNonNullElse(request.note(), ""), clock.instant());
        if (!store.save(paymentId, review)) {
            var problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "This payment was already reviewed");
            return ResponseEntity.status(HttpStatus.CONFLICT).body(problem);
        }
        return ResponseEntity.ok(review);
    }
}
