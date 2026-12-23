import { type ReactNode, useState } from "react";
import type { Item, Outcome } from "./system";
import { categoryName, money, OUTCOME, when } from "./words";

const EMPTY: Record<Outcome, string> = {
  REVIEW: "Nothing is waiting. Make a payment to see a decision.",
  BLOCK: "No payment was stopped yet.",
  APPROVE: "No payment was approved yet. Make one, or run “make demo” to load the sample.",
};

/**
 * One tray for each decision, with its receipts. On a wide screen the work to do stands left of the open receipt and
 * the rest right of it. On a small screen the trays stand in a row, and a click shows what is inside.
 */
export function Trays({
  items,
  open,
  onPick,
  children,
}: {
  items: Record<Outcome, Item[]> | null;
  open: Item | null;
  onPick: (item: Item) => void;
  children?: ReactNode;
}) {
  const [shown, setShown] = useState<Outcome | null>(null);
  const waiting = items?.REVIEW.filter((item) => !item.review).length;
  const tray = (outcome: Outcome) => (
    <section aria-label={OUTCOME[outcome]} className="tray" data-shown={shown === outcome}>
      <h2 className="tray-name">
        <span className="flex justify-between gap-3 max-desk:hidden">
          {OUTCOME[outcome]}
          {outcome === "REVIEW" && waiting ? <span className="text-led">{waiting} waiting</span> : null}
        </span>
        <button
          type="button"
          aria-expanded={shown === outcome}
          onClick={() => setShown(shown === outcome ? null : outcome)}
          className="size-full cursor-pointer desk:hidden"
        >
          {OUTCOME[outcome]}
        </button>
      </h2>
      <div className="tray-inside">
        {items?.[outcome].length === 0 && <p className="p-3">{EMPTY[outcome]}</p>}
        <ul>
          {items?.[outcome].map((item) => (
            <Row
              key={item.decision.paymentId}
              item={item}
              isOpen={item.decision.paymentId === open?.decision.paymentId}
              onPick={() => {
                setShown(null);
                onPick(item);
              }}
            />
          ))}
        </ul>
      </div>
    </section>
  );
  return (
    <>
      <div className="desk-side">
        {children}
        {tray("REVIEW")}
      </div>
      <div className="desk-side desk:col-start-3">
        {tray("BLOCK")}
        {tray("APPROVE")}
      </div>
    </>
  );
}

/** The top of a receipt. Where the open one was, the tray shows an empty place. */
function Row({ item: { decision, review }, isOpen, onPick }: { item: Item; isOpen: boolean; onPick: () => void }) {
  return (
    <li>
      <button type="button" aria-current={isOpen} onClick={onPick} className="tray-receipt">
        <span className="flex justify-between gap-3">
          <span className={`font-bold ${decision.outcome === "BLOCK" && !isOpen ? "text-stop" : ""}`}>
            {money(decision.amountPaise)}
          </span>
          <span>{when(decision.paidAt)}</span>
        </span>
        <span className="block truncate">{categoryName(decision.category)}</span>
        {review && <span className="block">{review.verdict === "FRAUD" ? "Marked as fraud" : "Marked as genuine"}</span>}
      </button>
    </li>
  );
}
