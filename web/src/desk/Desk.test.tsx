import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, expect, test, vi } from "vitest";
import { serveFilesFromDisk } from "../test-files";
import { Desk } from "./Desk";
import { PracticeSystem } from "./practice";
import type { FraudSystem } from "./system";

let system: FraudSystem;
beforeAll(async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  serveFilesFromDisk();
  system = await PracticeSystem.open();
}, 30_000);

const sheet = () => within(screen.getByRole("article"));

test("a payment gets a decision, reasons and an answer", async () => {
  const user = userEvent.setup();
  render(<Desk system={system} />);
  await user.click(await screen.findByRole("button", { name: "₹85,500 online at night" }));
  await user.click(screen.getByRole("button", { name: "Pay" }));
  expect(await sheet().findByRole("heading", { name: "₹85,500.00" })).toBeTruthy();
  expect(sheet().getByText("Stopped", { selector: "strong" })).toBeTruthy();
  expect(sheet().getByText("The amount is ₹85,500.00")).toBeTruthy();

  await user.click(sheet().getByRole("button", { name: "Yes, mark as genuine" }));
  expect((await sheet().findByRole("status")).textContent).toContain("Marked as genuine by you");
});

test("a wrong amount is explained and not sent", async () => {
  const user = userEvent.setup();
  const pay = vi.spyOn(system, "pay");
  render(<Desk system={system} />);
  const amount = await screen.findByLabelText("Amount in rupees");
  await user.clear(amount);
  await user.type(amount, "abc");
  await user.click(screen.getByRole("button", { name: "Pay" }));
  expect(screen.getByRole("alert").textContent).toContain("Enter an amount above 0");
  expect(pay).not.toHaveBeenCalled();
});

test("without the model the desk says that rules decided", async () => {
  const [known] = await system.list("all");
  const byRules = { ...known!, decision: { ...known!.decision, chance: null, outcome: "REVIEW" as const, reasons: [] } };
  const down: FraudSystem = Object.create(system, { list: { value: async () => [byRules] } });
  render(<Desk system={down} />);
  expect(await screen.findByText("Decided by rules")).toBeTruthy();
  expect(screen.getByText(/did not answer in time, so simple rules decided/)).toBeTruthy();
});
