import { useEffect, useState } from "react";
import { ChanceScale } from "./ChanceScale";
import { Reasons } from "./Reasons";
import type { FraudSystem, Item, Verdict } from "./system";
import { Tape } from "./Tape";
import { categoryName, money, OUTCOME, percent, when } from "./words";

/** One payment with everything a person needs to judge it. */
export function Sheet({ item, system, onReviewed }: { item: Item; system: FraudSystem; onReviewed: () => void }) {
  const { decision } = item;
  const [before, setBefore] = useState<Item[]>([]);

  useEffect(() => {
    let isCurrent = true;
    setBefore([]);
    void system.before(decision.paymentId).then((items) => isCurrent && setBefore(items));
    return () => {
      isCurrent = false;
    };
  }, [system, decision.paymentId]);

  return (
    <article
      id="sheet"
      aria-label={`Payment of ${money(decision.amountPaise)}`} className={`sheet sheet-${decision.outcome} px-5 pb-7 sm:px-8`}>
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 pt-4">
        <div>
          <h2 className="number text-5xl">{money(decision.amountPaise)}</h2>
          <p className="mt-2">
            {decision.merchant}, {categoryName(decision.category).toLowerCase()}
            <br />
            {decision.cardId}, {when(decision.paidAt)} UTC
          </p>
        </div>
        <p className="sm:text-right">
          <strong className="block text-3xl leading-tight font-bold [font-stretch:116%]">{OUTCOME[decision.outcome]}</strong>
          {decision.chance === null ? "Decided by rules" : `Chance of fraud: ${percent(decision.chance)}`}
        </p>
      </header>

      <div className="mt-7">
        <ChanceScale decision={decision} cutoffs={system.cutoffs} />
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1.15fr]">
        <section>
          <h3 className="mb-3 text-xl">Why</h3>
          <Reasons item={item} />
        </section>
        <section>
          <h3 className="mb-3 text-xl">This card's last {before.length} payments</h3>
          <Tape before={before} now={item} />
        </section>
      </div>

      <div className="mt-7 border-t-2 border-ink pt-5">
        <Answer key={decision.paymentId} item={item} system={system} onReviewed={onReviewed} />
      </div>
    </article>
  );
}

function Answer({ item, system, onReviewed }: { item: Item; system: FraudSystem; onReviewed: () => void }) {
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");

  if (item.review)
    return (
      <div role="status">
        <p className="text-xl font-bold">
          {item.review.verdict === "FRAUD" ? "Marked as fraud" : "Marked as genuine"} by{" "}
          {item.review.reviewer === "You" ? "you" : item.review.reviewer}
        </p>
        {item.review.note && <p>{item.review.note}</p>}
        <p>{truth(item)}</p>
      </div>
    );

  async function answer(verdict: Verdict) {
    try {
      await system.review(item.decision.paymentId, verdict, note.trim());
      onReviewed();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <>
      <h3 className="text-xl">Did the owner make this payment?</h3>
      <label className="mt-3 block max-w-xl">
        Note (optional)
        <input className="field mt-1" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="button" onClick={() => void answer("FRAUD")}>
          No, mark as fraud
        </button>
        <button type="button" className="button button-quiet" onClick={() => void answer("GENUINE")}>
          Yes, mark as genuine
        </button>
      </div>
      {problem && (
        <p role="alert" className="mt-3 font-semibold text-stop">
          Not saved: {problem}
        </p>
      )}
    </>
  );
}

function truth(item: Item): string {
  if (item.wasFraud === undefined) return "The answer is saved and cannot be changed.";
  const wasRight = item.wasFraud === (item.review?.verdict === "FRAUD");
  return `${wasRight ? "You were right" : "Not this time"}: in the simulation this payment was ${item.wasFraud ? "fraud" : "genuine"}.`;
}
