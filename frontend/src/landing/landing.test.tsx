import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { PracticeSystem } from "../desk/practice";
import { money } from "../desk/words";
import { serveFilesFromDisk } from "../test-files";
import { Landing } from "./Landing";
import { type Choice, count, DOUBTFUL, GAME, ofModel } from "./score";

const LET = "Let it through";
const STOP = "Stop it";

test("the payments on the page are real decisions of the model", { timeout: 30_000 }, async () => {
  serveFilesFromDisk();
  const system = await PracticeSystem.open();
  for (const slip of [...GAME, DOUBTFUL]) {
    const { decision, wasFraud } = await system.find(slip.paymentId);
    expect(decision).toMatchObject({
      paidAt: slip.paidAt,
      amountPaise: slip.amountPaise,
      category: slip.category,
      outcome: slip.outcome,
    });
    expect(decision.chance).toBeCloseTo(slip.chance, 3);
    expect(wasFraud).toBe(slip.wasFraud);
    expect(decision.features.homeDistanceKm).toBeCloseTo(slip.homeKm, -0.3);
    expect(Math.round(decision.features.meanAmountPaise)).toBe(slip.usualPaise);
    expect(Math.round(decision.features.categoryMeanPaise)).toBe(slip.usualHerePaise);
  }
  // What the short explanations say.
  const facts = await Promise.all([...GAME, DOUBTFUL].map(async (slip) => (await system.find(slip.paymentId)).decision));
  const [restaurant, fuel, online, evening, groceries, doubtful] = facts as [(typeof facts)[0], ...typeof facts];
  expect(restaurant.features.amountToMean).toBeCloseTo(3, 0);
  expect(fuel!.reasons.slice(0, 2).map(({ feature }) => feature)).toEqual(["amount_paise", "category"]);
  expect(online!.features.amountToMean).toBeCloseTo(11, 0);
  expect(evening!.features.spent24hPaise).toBe(49_531_50);
  expect(groceries!.cardId).toBe(restaurant.cardId);
  expect(groceries!.features.categoryMeanPaise).toBeCloseTo(8_150_40, 0);
  expect(doubtful!.features.amountToMean).toBeCloseTo(9, 0);
});

test("the game is fair: honest and stolen cards, one mistake of the model and one question to a person", () => {
  expect(GAME.length).toBe(5);
  expect(GAME.filter((slip) => slip.wasFraud).length).toBe(3);
  expect(count(GAME.map(ofModel), GAME)).toEqual({
    right: 3,
    wrong: 1,
    asked: 1,
    stolenLetThroughPaise: 67_624_20,
    honestStopped: 0,
  });
});

test("the same rules count for the visitor and the model", () => {
  const all = (choice: Choice) => count(GAME.map(() => choice), GAME);
  const stolen = GAME.filter((slip) => slip.wasFraud).reduce((sum, slip) => sum + slip.amountPaise, 0);
  expect(all("LET")).toEqual({ right: 2, wrong: 3, asked: 0, stolenLetThroughPaise: stolen, honestStopped: 0 });
  expect(all("STOP")).toEqual({ right: 3, wrong: 2, asked: 0, stolenLetThroughPaise: 0, honestStopped: 2 });
});

/** The words of one row of a table, for example ["Right", "2", "3"]. */
const row = (name: string) =>
  [...screen.getByRole("row", { name: new RegExp(`^${name}`) }).children].map((cell) => cell.textContent);

test("the game works with the keyboard and prints an honest result", async () => {
  const user = userEvent.setup();
  render(<Landing />);
  // The way out is there from the start.
  expect(screen.getAllByRole("link", { name: /review desk/i }).length).toBeGreaterThan(0);
  expect(screen.getByRole("region", { name: "Payment 1 of 5" }).textContent).toContain(money(GAME[0]!.amountPaise));

  await user.tab();
  while (document.activeElement !== screen.getByRole("button", { name: LET })) await user.tab();
  await user.keyboard("{Enter}"); // honest: right
  // The stamp has a line of its own after the last amount, so it cannot cover one.
  const first = screen.getByRole("region", { name: "Payment 1 of 5" }).textContent!;
  expect(first.endsWith(`${money(GAME[0]!.usualHerePaise)}Your answerLet through`)).toBe(true);
  expect(screen.getByRole("region", { name: "Payment 2 of 5" })).toBeTruthy();
  expect(screen.getAllByRole("status")[0]!.textContent).toContain("Payment 2 of 5: ₹760.50");
  await user.keyboard("{Enter}"); // stolen: wrong
  await user.keyboard("{Enter}"); // stolen: wrong
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: STOP }));
  await user.keyboard(" "); // honest: wrong
  expect(screen.queryByRole("heading", { name: "Your receipt" })).toBeNull();
  await user.keyboard(" "); // stolen: right

  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Your receipt" }));
  expect(screen.queryByRole("button", { name: STOP })).toBeNull();
  expect(row("Right")).toEqual(["Right", "2", "3"]);
  expect(row("Wrong")).toEqual(["Wrong", "3", "1"]);
  expect(row("Asked a person")).toEqual(["Asked a person", "0", "1"]);
  expect(row("Honest customers stopped")).toEqual(["Honest customers stopped", "1", "0"]);
  expect(row("Stolen money let through")).toEqual(["Stolen money let through", "₹68,384.70", "₹67,624.20"]);
  expect(screen.getByText(/You stopped 1 honest customer\. That person goes home without their shopping/)).toBeTruthy();
  expect(screen.getByText(/We picked these five/).textContent).toContain("about 4 of every 1,000");
});

test("stopping everybody is not a way to win", async () => {
  const user = userEvent.setup();
  render(<Landing />);
  for (let i = 0; i < GAME.length; i++) await user.click(screen.getByRole("button", { name: STOP }));
  expect(row("Wrong")).toEqual(["Wrong", "2", "1"]);
  expect(screen.getByText(/You stopped 2 honest customers\. They go home without their shopping/)).toBeTruthy();
});
