import { useState } from "react";
import type { Item } from "./system";
import { categoryName, money, OUTCOME, when } from "./words";

const FILL = { APPROVE: "fill-white-sheet", REVIEW: "fill-yellow-sheet", BLOCK: "fill-pink-sheet" };
const HEIGHT = 96;
const STEP = 12;

/** The card's last payments in order, the way the transformer reads them. Taller means more money. */
export function Tape({ before, now }: { before: Item[]; now: Item }) {
  const [shown, setShown] = useState<Item | null>(null);
  const items = [...before].reverse().concat(now);
  const most = Math.max(...items.map((item) => item.decision.amountPaise));
  // A square root keeps small payments visible next to a very large one.
  const height = (item: Item) => Math.max(5, Math.sqrt(item.decision.amountPaise / most) * HEIGHT);
  const width = 51 * STEP;
  const offset = (51 - items.length) * STEP;
  const { decision } = shown ?? now;
  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${HEIGHT + 4}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={`The ${before.length} payments before this one, and this one at the right end`}
        onMouseLeave={() => setShown(null)}
      >
        <line x1="0" x2={width} y1={HEIGHT + 1} y2={HEIGHT + 1} className="stroke-ink" strokeWidth="1.5" />
        {items.map((item, index) => {
          const tall = height(item);
          const x = offset + index * STEP;
          const isNow = item === now;
          return (
            <g key={item.decision.paymentId} onMouseEnter={() => setShown(item)}>
              <rect x={x} y="0" width={STEP} height={HEIGHT} fill="transparent" />
              <rect
                x={x + 1.5}
                y={HEIGHT - tall}
                width={STEP - 3}
                height={tall}
                strokeWidth="1.5"
                className={isNow ? "fill-carbon stroke-carbon" : `${FILL[item.decision.outcome]} stroke-ink`}
                opacity={shown && shown !== item ? 0.45 : 1}
              />
            </g>
          );
        })}
      </svg>
      <p className="number mt-2 min-h-12 text-sm">
        <strong>{shown && shown !== now ? "Earlier payment" : "This payment"}:</strong> {money(decision.amountPaise)} at{" "}
        {decision.merchant}, {when(decision.paidAt)}
      </p>
      <details className="text-sm">
        <summary className="link cursor-pointer">Show these payments as a list</summary>
        <div className="mt-3 max-h-64 overflow-auto bg-white-sheet">
          <table className="number w-full text-left">
            <thead className="sticky top-0 bg-white-sheet">
              <tr>
                {["When", "Amount", "Kind of shop", "Decision"].map((name) => (
                  <th key={name} scope="col" className="px-3 py-2">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {before.map(({ decision: past }) => (
                <tr key={past.paymentId} className="border-t border-line">
                  <td className="px-3 py-1.5 whitespace-nowrap">{when(past.paidAt)}</td>
                  <td className="px-3 py-1.5">{money(past.amountPaise)}</td>
                  <td className="px-3 py-1.5">{categoryName(past.category)}</td>
                  <td className="px-3 py-1.5">{OUTCOME[past.outcome]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
