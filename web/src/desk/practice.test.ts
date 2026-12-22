import { beforeAll, expect, test } from "vitest";
import { serveFilesFromDisk } from "../test-files";
import { nextTime, PracticeSystem } from "./practice";
import type { NewPayment } from "./system";

let system: PracticeSystem;
beforeAll(async () => {
  serveFilesFromDisk();
  system = await PracticeSystem.open();
}, 30_000);

const payment = (part: Partial<NewPayment>): NewPayment => ({
  card: system.cards[0]!,
  paise: system.cards[0]!.usualPaise,
  category: "grocery_pos",
  hour: 12,
  kmFromHome: 8,
  ...part,
});

test("the decisions are the ones Python's scores give", async () => {
  const items = await system.list("all");
  expect(items.length).toBeGreaterThan(90);
  const python = new Map<string, number>();
  const sample = await (await fetch("practice.json")).json();
  for (const card of sample.cards) for (const row of card.payments) python.set(row[0], row[8]);
  let compared = 0;
  for (const { decision } of items) {
    const expected = python.get(decision.paymentId)!;
    if (expected === 0) continue; // from the training months, so Python did not score it
    expect(Math.abs(decision.chance! - expected)).toBeLessThan(1e-3);
    expect(decision.outcome === "BLOCK").toBe(expected >= system.cutoffs.blockFrom);
    compared++;
  }
  expect(compared).toBeGreaterThan(50);
});

test("a usual payment is approved and a large one at night is stopped", async () => {
  expect((await system.pay(payment({}))).decision.outcome).toBe("APPROVE");
  const night = await system.pay(payment({ paise: 85_500_00, category: "shopping_net", hour: 23 }));
  expect(night.decision.outcome).toBe("BLOCK");
  expect(night.decision.reasons.length).toBeGreaterThan(0);
  expect((await system.before(night.decision.paymentId)).length).toBe(50);
});

test("an answered payment leaves the waiting list", async () => {
  const [first] = await system.list("waiting");
  await system.review(first!.decision.paymentId, "FRAUD", "Called the owner");
  const waiting = await system.list("waiting");
  expect(waiting.map((item) => item.decision.paymentId)).not.toContain(first!.decision.paymentId);
  expect((await system.find(first!.decision.paymentId)).review?.note).toBe("Called the owner");
});

test("the next time is after the last payment and at the chosen hour", () => {
  const last = Date.UTC(2025, 9, 1, 23, 30);
  for (const hour of [0, 12, 23]) {
    const next = nextTime(last, hour);
    expect(next).toBeGreaterThan(last);
    expect(new Date(next).getUTCHours()).toBe(hour);
  }
});
