import { useCallback, useEffect, useState } from "react";
import { PayForm } from "./PayForm";
import { Sheet } from "./Sheet";
import type { FraudSystem, Item, Show } from "./system";
import { categoryName, money, OUTCOME, when } from "./words";

const TABS: { show: Show; name: string; empty: string }[] = [
  { show: "waiting", name: "To check", empty: "Nothing is waiting. Make a payment to see a decision." },
  { show: "blocked", name: "Stopped", empty: "No payment was stopped yet." },
  { show: "all", name: "All", empty: "No payments yet. Make one, or run “make demo” to load the sample." },
];
const REFRESH_MS = 3000;

export function Desk({ system }: { system: FraudSystem }) {
  const [show, setShow] = useState<Show>("waiting");
  const [items, setItems] = useState<Item[] | null>(null);
  const [open, setOpen] = useState<Item | null>(null);
  const [problem, setProblem] = useState("");

  const refresh = useCallback(async () => {
    try {
      const next = await system.list(show);
      setItems(next);
      setOpen((current) => current ?? next[0] ?? null);
      setProblem("");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }, [system, show]);

  useEffect(() => {
    void refresh();
    if (system.isPractice) return; // nothing changes there by itself
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [system, refresh]);

  async function afterReview() {
    if (open) setOpen(await system.find(open.decision.paymentId));
    await refresh();
  }

  const tab = TABS.find((other) => other.show === show)!;
  return (
    <div className="mx-auto grid max-w-[88rem] items-start gap-6 px-4 pb-16 sm:px-8 lg:grid-cols-[23rem_1fr]">
      <div className="space-y-6">
        <PayForm
          system={system}
          onPaid={(item) => {
            setOpen(item);
            void refresh();
            showSheet();
          }}
        />
        <section aria-label="Payments">
          <div role="tablist" aria-label="Which payments" className="flex gap-1">
            {TABS.map((other) => (
              <button
                key={other.show}
                type="button"
                role="tab"
                aria-selected={other.show === show}
                className={`cursor-pointer px-4 py-2 font-semibold ${other.show === show ? "bg-ink text-white" : "bg-line/60 hover:bg-line"}`}
                onClick={() => setShow(other.show)}
              >
                {other.name}
              </button>
            ))}
          </div>
          {problem && (
            <p role="alert" className="bg-white-sheet p-4 font-semibold text-stop">
              The desk cannot reach the system: {problem}
            </p>
          )}
          {items?.length === 0 && <p className="bg-white-sheet p-4">{tab.empty}</p>}
          <ul className="max-h-[34rem] space-y-0.5 overflow-y-auto">
            {items?.map((item) => (
              <Row
                key={item.decision.paymentId}
                item={item}
                isOpen={item.decision.paymentId === open?.decision.paymentId}
                onOpen={() => {
                  setOpen(item);
                  showSheet();
                }}
              />
            ))}
          </ul>
        </section>
      </div>
      {open && <Sheet item={open} system={system} onReviewed={() => void afterReview()} />}
    </div>
  );
}

/** On a phone the sheet is below the list, so go there. */
function showSheet() {
  if (window.matchMedia("(max-width: 1023px)").matches)
    requestAnimationFrame(() => document.getElementById("sheet")?.scrollIntoView({ block: "start" }));
}

function Row({ item, isOpen, onOpen }: { item: Item; isOpen: boolean; onOpen: () => void }) {
  const { decision, review } = item;
  return (
    <li>
      <button
        type="button"
        aria-current={isOpen}
        onClick={onOpen}
        className={`number grid w-full cursor-pointer grid-cols-[1fr_auto] gap-x-3 border-l-8 px-3 py-2.5 text-left sheet-${decision.outcome} ${isOpen ? "border-carbon" : "border-transparent hover:border-faded"}`}
      >
        <span className="truncate font-semibold">{categoryName(decision.category)}</span>
        <span className="font-semibold">{money(decision.amountCents)}</span>
        <span className="text-sm">{when(decision.paidAt)}</span>
        <span className="text-sm">
          {review ? (review.verdict === "FRAUD" ? "Marked as fraud" : "Marked as genuine") : OUTCOME[decision.outcome]}
        </span>
      </button>
    </li>
  );
}
