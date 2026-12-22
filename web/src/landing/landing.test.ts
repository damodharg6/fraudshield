import { expect, test } from "vitest";
import { PracticeSystem } from "../desk/practice";
import { serveFilesFromDisk } from "../test-files";
import slips from "./slips.json";

test("the three slips on the page are real decisions of the model", { timeout: 30_000 }, async () => {
  serveFilesFromDisk();
  const system = await PracticeSystem.open();
  for (const slip of slips) {
    const { decision } = await system.find(slip.paymentId);
    expect(decision).toMatchObject({
      paidAt: slip.paidAt,
      amountPaise: slip.amountPaise,
      category: slip.category,
      outcome: slip.outcome,
    });
    expect(decision.chance).toBeCloseTo(slip.chance, 3);
  }
  const [stopped, , approved] = await Promise.all(slips.map((slip) => system.find(slip.paymentId)));
  expect(stopped!.decision.cardId).toBe(approved!.decision.cardId);
  expect(stopped!.decision.features.amountToMean).toBeCloseTo(3, 0);
  expect(stopped!.decision.features.categoryMeanPaise).toBeCloseTo(8_150_40, 0);
});
