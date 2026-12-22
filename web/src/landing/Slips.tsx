import { useState } from "react";
import { categoryName, money, OUTCOME, percent, when } from "../desk/words";
import slips from "./slips.json";
import type { Outcome } from "../desk/system";

/** Three real decisions of the model, as the three sheets of an old card slip. A click brings a sheet to the front. */
export function Slips() {
  const [front, setFront] = useState(0);
  return (
    <div className="grid min-w-0 pr-6 pb-24 [--aside:0.75rem] [grid-template-areas:'stack'] sm:pr-16 sm:[--aside:2rem]">
      {slips.map((slip, index) => {
        const depth = (index - front + slips.length) % slips.length;
        return (
          <button
            key={slip.paymentId}
            type="button"
            aria-pressed={depth === 0}
            aria-label={`${OUTCOME[slip.outcome as Outcome]}: ${money(slip.amountPaise)}`}
            onClick={() => setFront(depth === 0 ? (front + 1) % slips.length : index)}
            className="cursor-pointer text-left transition-transform duration-300 [grid-area:stack] motion-reduce:transition-none"
            style={{ zIndex: 3 - depth, transform: `translate(calc(${depth} * var(--aside)), ${depth * 3.1}rem)` }}
          >
            <span className="block drop-shadow-[0_2px_0_rgb(27_37_96/0.35)]">
              <span className={`sheet sheet-${slip.outcome} flex h-[21rem] flex-col px-6 pb-3 sm:px-8`}>
                <span className={depth === 0 ? "" : "invisible"}>
                <span className="number mt-3 block text-[2.6rem] leading-tight font-bold sm:text-5xl [font-stretch:116%]">{money(slip.amountPaise)}</span>
                <span className="mt-1 block">
                  {categoryName(slip.category)}, {when(slip.paidAt)}
                </span>
                <span className="mt-6 block border-t-2 border-ink pt-3 font-semibold">
                  Chance of fraud: {percent(slip.chance)}
                </span>
                <span className="mt-1 block max-w-sm">{slip.why}</span>
                </span>
                <span className="mt-auto text-2xl font-bold [font-stretch:116%]">{OUTCOME[slip.outcome as Outcome]}</span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
