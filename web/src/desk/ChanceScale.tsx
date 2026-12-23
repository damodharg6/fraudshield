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
      <p>
        The model did not answer in time, so simple rules decided. Rules give no chance, and they never stop a payment
        by themselves.
      </p>
    );
  const review = place(cutoffs.reviewFrom);
  const block = place(cutoffs.blockFrom);
  return (
    <div role="img" aria-label={`Chance of fraud: ${percent(chance)}. Payments are stopped from ${percent(cutoffs.blockFrom)}.`}>
      <div className="relative flex h-5 border-2 border-ink">
        <div style={{ width: `${review}%` }} />
        <div className="hatched border-x-2 border-ink" style={{ width: `${block - review}%` }} />
        <div className="grow bg-stop" />
        <div
          className="absolute -inset-y-2.5 w-2 -translate-x-1/2 bg-ink ring-2 ring-paper"
          style={{ left: `${place(chance)}%` }}
        />
      </div>
      <div className="relative mt-3 h-6 text-[0.9375rem]">
        {MARKS.map((mark, index) => (
          <span
            key={mark}
            className={`absolute -translate-x-1/2 ${index % 2 ? "max-sm:hidden" : ""}`}
            style={{ left: `${place(mark)}%` }}
          >
            {mark * 100}%
          </span>
        ))}
      </div>
    </div>
  );
}
