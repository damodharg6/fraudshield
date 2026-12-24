import { useId, useState } from "react";
import type { Item } from "./system";
import { categoryName, money, OUTCOME, when } from "./words";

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
  const lines = useId();
  const fill = { APPROVE: "var(--color-paper)", REVIEW: `url(#${lines})`, BLOCK: "var(--color-stop)" };
  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${HEIGHT + 4}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={`The ${before.length} payments before this one, and this one at the right end`}
        onMouseLeave={() => setShown(null)}
      >
        <pattern id={lines} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0V4" className="stroke-ink" strokeWidth="3" />
        </pattern>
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
                fill={isNow ? "var(--color-ink)" : fill[item.decision.outcome]}
                className="stroke-ink"
                opacity={shown && shown !== item ? 0.45 : 1}
              />
            </g>
          );
        })}
      </svg>
      <p className="mt-2 min-h-12">
        <strong>{shown && shown !== now ? "Earlier payment" : "This payment"}:</strong> {money(decision.amountPaise)} at{" "}
        {decision.merchant}, {when(decision.paidAt)}
      </p>
      <p className="mt-1">Taller means more money. This payment is black, stopped ones are red.</p>
      <details className="mt-1">
        <summary className="link cursor-pointer">Show these payments as a list</summary>
        <div className="mt-3 max-h-64 overflow-auto text-[0.9375rem]">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-paper">
              <tr>
                {["When", "Amount", "Kind of shop", "Decision"].map((name) => (
                  <th key={name} scope="col" className="py-2 pr-3">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {before.map(({ decision: past }) => (
                <tr key={past.paymentId} className="dotted">
                  <td className="py-1.5 pr-3 whitespace-nowrap">{when(past.paidAt)}</td>
                  <td className="py-1.5 pr-3">{money(past.amountPaise)}</td>
                  <td className="py-1.5 pr-3">{categoryName(past.category)}</td>
                  <td className="py-1.5 pr-3">{OUTCOME[past.outcome]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
