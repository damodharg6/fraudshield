# 8. The real model in the browser

**Status:** accepted, December 2026

**Problem.** People who look at this project should be able to try it without installing anything. The full system
needs seven containers, and a server for them costs money every month.

**Decision.** The public website runs the same two models in the browser, in about 460 lines of TypeScript with no
machine learning library. The desk talks to one interface, `FraudSystem`. On the website this is `PracticeSystem` (the
model and simulated payments in the browser). After `make up` it is `ServerSystem` (the live services). The screens do
not know which one they have.

**How we know it is the same model.** Tests compare the chance and the reasons with Python for saved examples, and the
14 facts for 600 payments. Every decision in the list is compared with Python's score too.

**What we give up.** The website shows the model and the desk, but not Kafka, Redis or the failure handling. The page
says so. Visitors download about 1 MB, and the model's numbers are public. For a real fraud system that would be a
mistake, because thieves could test their payments against it.
