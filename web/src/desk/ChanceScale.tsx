import type { Decision } from "./system";
import { percent } from "./words";

const MARKS = [0.001, 0.01, 0.1, 0.5, 0.9, 0.99, 0.999];
const END = Math.log(0.9995 / 0.0005);

/** Where a chance sits on the line, from 0 to 100. Small chances get as much room as large ones. */
function place(chance: number): number {
  const safe = Math.min(Math.max(chance, 0.0005), 0.9995);
  return 50 + (50 * Math.log(safe / (1 - safe))) / END;
}

export function ChanceScale({ decision, cutoffs }: { decision: Decision; cutoffs: { reviewFrom: number; blockFrom: number } }) {
  const { chance } = decision;
  if (chance === null)
    return (
      <p className="max-w-prose">
        The model did not answer in time, so simple rules decided. Rules give no chance, and they never stop a payment
        by themselves.
      </p>
    );
  const review = place(cutoffs.reviewFrom);
  const block = place(cutoffs.blockFrom);
  const parts = [
    { name: "Approved", from: 0, to: review, color: "bg-white-sheet" },
    { name: "A person checks", from: review, to: block, color: "bg-yellow-sheet" },
    { name: "Stopped", from: block, to: 100, color: "bg-pink-sheet" },
  ];
  return (
    <div role="img" aria-label={`Chance of fraud: ${percent(chance)}. Payments are stopped from ${percent(cutoffs.blockFrom)}.`}>
      <div className="relative h-5 border-2 border-ink">
        {parts.map((part) => (
          <div
            key={part.name}
            className={`absolute inset-y-0 ${part.color} ${part.from ? "border-l-2 border-ink" : ""}`}
            style={{ left: `${part.from}%`, width: `${part.to - part.from}%` }}
          />
        ))}
        <div
          className="absolute -inset-y-2.5 w-1.5 -translate-x-1/2 bg-carbon ring-2 ring-white-sheet"
          style={{ left: `${place(chance)}%` }}
        />
      </div>
      <div className="relative mt-3 h-5 text-sm text-ink">
        {MARKS.map((mark) => (
          <span key={mark} className="number absolute -translate-x-1/2" style={{ left: `${place(mark)}%` }}>
            {mark * 100}%
          </span>
        ))}
      </div>
    </div>
  );
}
