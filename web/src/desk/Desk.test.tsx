import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { serveApi, serveFilesFromDisk } from "../test-files";
import { Desk } from "./Desk";
import { PracticeSystem } from "./practice";
import { ServerSystem } from "./server";
import type { FraudSystem, Show } from "./system";

let system: FraudSystem;
beforeAll(async () => {
  serveFilesFromDisk();
  system = await PracticeSystem.open();
}, 30_000);
beforeEach(serveFilesFromDisk);
afterEach(() => vi.restoreAllMocks());

const receipt = () => within(screen.getByRole("article"));
const tray = (name: string) => within(screen.getByRole("region", { name }));
/** The receipts in a tray, without the button that opens it on a small screen. */
const inTray = (name: string) => tray(name).queryAllByRole("listitem");

const scrolledTo = () => vi.mocked(Element.prototype.scrollIntoView).mock.instances.at(-1);

test("a payment gets a decision, reasons and an answer", async () => {
  const user = userEvent.setup();
  render(<Desk system={system} />);
  await user.click(await screen.findByRole("button", { name: "₹85,500 online at night" }));
  await user.click(screen.getByRole("button", { name: "Pay" }));
  expect(await receipt().findByRole("heading", { name: "₹85,500.00" })).toBeTruthy();
  // The page goes to the place of the receipt, because the receipt itself is still being printed.
  await waitFor(() => expect(scrolledTo()).toBe(screen.getByRole("article").parentElement));
  expect(receipt().getByText("Stopped", { selector: "strong" })).toBeTruthy();
  expect(receipt().getByText("The amount is ₹85,500.00")).toBeTruthy();
  expect(receipt().getByRole("heading", { name: "Points to fraud" })).toBeTruthy();
  await waitFor(() => expect(inTray("Stopped")[0]!.textContent).toContain("₹85,500.00"));

  await user.click(receipt().getByRole("button", { name: "Yes, mark as genuine" }));
  const saved = await receipt().findByRole("status");
  expect(saved.textContent).toContain("Marked as genuine by you");
  expect(document.activeElement).toBe(saved);
  expect(receipt().queryByRole("button", { name: "Yes, mark as genuine" })).toBeNull();
});

test("everything works with the keyboard alone", async () => {
  const user = userEvent.setup();
  render(<Desk system={system} />);
  const idea = await screen.findByRole("button", { name: "Usual groceries" });
  while (document.activeElement !== idea) await user.tab();
  await user.keyboard("{Enter}");
  while (document.activeElement !== screen.getByRole("button", { name: "Pay" })) await user.tab();
  await user.keyboard("{Enter}");
  expect(await screen.findByText("Approved", { selector: "strong" })).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("article")));

  const answer = receipt().getByRole("button", { name: "No, mark as fraud" });
  for (let i = 0; i < 10 && document.activeElement !== answer; i++) await user.tab();
  await user.keyboard(" ");
  expect((await receipt().findByRole("status")).textContent).toContain("Marked as fraud by you");
});

test("each tray holds the payments with its decision, and one can be picked up", async () => {
  const user = userEvent.setup();
  render(<Desk system={system} />);
  await waitFor(() => expect(inTray("Approved").length).toBeGreaterThan(0));
  const all = await system.list("all");
  for (const [name, outcome] of [["Approved", "APPROVE"], ["Stopped", "BLOCK"]] as const) {
    const amounts = all.filter(({ decision }) => decision.outcome === outcome).length;
    expect(inTray(name).length).toBeGreaterThanOrEqual(amounts);
  }
  const wanted = (await system.list("waiting"))[1]!;
  const row = within(inTray("A person checks")[1]!).getByRole("button");
  await user.click(row);
  expect(row.getAttribute("aria-current")).toBe("true");
  expect(receipt().getByText(wanted.decision.merchant)).toBeTruthy();
  expect(receipt().getByText("A person checks", { selector: "strong" })).toBeTruthy();

  await user.type(receipt().getByLabelText("Note (optional)"), "Called the owner");
  await user.click(receipt().getByRole("button", { name: "No, mark as fraud" }));
  const answered = await receipt().findByRole("status");
  expect(answered.textContent).toContain("Called the owner");
  expect(answered.textContent).toContain(wanted.wasFraud ? "You were right" : "Not this time");
  await waitFor(() => expect(tray("A person checks").getByText("Marked as fraud")).toBeTruthy());
});

test("a wrong amount is explained and not sent", async () => {
  const user = userEvent.setup();
  const pay = vi.spyOn(system, "pay");
  render(<Desk system={system} />);
  const amount = await screen.findByLabelText(/^Amount in rupees/);
  await user.clear(amount);
  await user.type(amount, "abc");
  await user.click(screen.getByRole("button", { name: "Pay" }));
  expect(screen.getByRole("alert").textContent).toContain("Enter an amount above 0");
  expect(pay).not.toHaveBeenCalled();
});

test("without the model the desk says that rules decided", async () => {
  const [known] = await system.list("all");
  const decision = {
    ...known!.decision,
    chance: null,
    outcome: "REVIEW" as const,
    reasons: [{ feature: "amount_to_mean" as const, weight: null }],
  };
  const down: FraudSystem = Object.create(system, {
    list: { value: async (show: Show) => (show === "blocked" ? [] : [{ ...known!, decision }]) },
  });
  render(<Desk system={down} />);
  expect(await screen.findByText("Decided by rules")).toBeTruthy();
  expect(screen.getByText(/did not answer in time, so simple rules decided/)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Why the rules ask a person" })).toBeTruthy();
  expect(screen.getByText("No payment was stopped yet.")).toBeTruthy();
});

test("the live desk works the same through the API, and says when the services are gone", async () => {
  const user = userEvent.setup();
  const services = serveApi(system);
  const live = await ServerSystem.open();
  render(<Desk system={live} />);
  await waitFor(() => expect(inTray("Stopped").length).toBeGreaterThan(0));
  await user.click(screen.getByRole("button", { name: "₹28,800 of groceries at 2 am" }));
  await user.click(screen.getByRole("button", { name: "Pay" }));
  expect(await receipt().findByRole("heading", { name: "₹28,800.00" })).toBeTruthy();
  await user.click(receipt().getByRole("button", { name: "No, mark as fraud" }));
  expect((await receipt().findByRole("status")).textContent).toContain("The answer is saved and cannot be changed.");

  services.areDown = true;
  expect((await screen.findByRole("alert", {}, { timeout: 5000 })).textContent).toContain("cannot reach the system");
  services.areDown = false;
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull(), { timeout: 5000 });
});
