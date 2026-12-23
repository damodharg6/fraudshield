import { useEffect, useRef, useState } from "react";
import { Line } from "../paper";
import { ChanceScale } from "./ChanceScale";
import { Reasons } from "./Reasons";
import type { FraudSystem, Item, Verdict } from "./system";
import { Tape } from "./Tape";
import { categoryName, money, OUTCOME, percent, when } from "./words";

/** One payment with everything a person needs to judge it. The answer is a stub at the end, to tear off. */
export function Receipt({
  item,
  system,
  isNew,
  onReviewed,
}: {
  item: Item;
  system: FraudSystem;
  /** It comes out of the machine. Otherwise somebody took it from a tray. */
  isNew: boolean;
  onReviewed: () => void;
}) {
  const { decision } = item;
  const [before, setBefore] = useState<Item[]>([]);
  const amount = money(decision.amountPaise);

  useEffect(() => {
    let isCurrent = true;
    setBefore([]);
    void system.before(decision.paymentId).then((items) => isCurrent && setBefore(items));
    return () => {
      isCurrent = false;
    };
  }, [system, decision.paymentId]);

  return (
    <article id="receipt" tabIndex={-1} aria-label={`Payment of ${amount}`} className={isNew ? "prints" : ""}>
      <div className={`roll torn-top w-full! pt-3 ${item.review ? "torn-end" : ""}`}>
        <h2 className={`${amount.length > 10 ? "text-[2.5rem]" : "text-[3.125rem] max-[23rem]:text-[2.5rem]"} sm:text-[3.75rem]`}>{amount}</h2>
        <dl className="mt-1">
          <Line name="Shop">
            <span className="whitespace-normal">{decision.merchant}</span>
          </Line>
          <Line name="Kind of shop">{categoryName(decision.category)}</Line>
          <Line name="Card">{decision.cardId}</Line>
          <Line name="Time">{when(decision.paidAt)} UTC</Line>
        </dl>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 pr-1 pl-1">
          <strong className={`stamp stamp-${decision.outcome} text-2xl`}>{OUTCOME[decision.outcome]}</strong>
          <p className="ml-auto text-right">
            {decision.chance === null ? (
              "Decided by rules"
            ) : (
              <>
                Chance of fraud: <b>{percent(decision.chance)}</b>
              </>
            )}
          </p>
        </div>
        <div className="mt-6">
          <ChanceScale decision={decision} cutoffs={system.cutoffs} />
        </div>
        <section className="mt-5">
          <h3 className="mb-1.5 text-lg">Why</h3>
          <Reasons item={item} />
        </section>
        <hr className="perforation my-6" />
        <section>
          <h3 className="mb-2 text-lg">This card's last {before.length} payments</h3>
          <Tape before={before} now={item} />
        </section>
        <div className="h-4" />
      </div>
      <Stub key={decision.paymentId} item={item} system={system} onReviewed={onReviewed} />
    </article>
  );
}

function Stub({ item, system, onReviewed }: { item: Item; system: FraudSystem; onReviewed: () => void }) {
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [wasAnsweredHere, setAnsweredHere] = useState(false);
  const saved = useRef<HTMLDivElement>(null);
  const { review } = item;

  useEffect(() => {
    if (review && wasAnsweredHere) saved.current!.focus({ preventScroll: true });
  }, [review, wasAnsweredHere]);

  async function answer(verdict: Verdict) {
    try {
      await system.review(item.decision.paymentId, verdict, note.trim());
      setAnsweredHere(true);
      onReviewed();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <div className={`roll torn-end stub w-full! pb-5 ${review ? "stub-torn torn-top" : ""}`}>
      {review ? (
        <div ref={saved} tabIndex={-1} role="status" className="pt-5 outline-none">
          <p className={`stamp mb-7 ml-1 text-xl [rotate:-4deg] ${review.verdict === "FRAUD" ? "stamp-BLOCK" : ""}`}>
            {review.verdict === "FRAUD" ? "Marked as fraud" : "Marked as genuine"} by{" "}
            {review.reviewer === "You" ? "you" : review.reviewer}
          </p>
          {review.note && <p>Note: {review.note}</p>}
          <p>{truth(item)}</p>
        </div>
      ) : (
        <>
          <hr className="perforation mt-0 mb-5" />
          <h3 className="text-lg">Did the owner make this payment?</h3>
          <label className="mt-1 flex items-baseline gap-2">
            <span className="shrink-0">Note (optional)</span>
            <input
              className="written min-w-0 grow"
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="mt-5 grid grid-cols-2 gap-4">
            <button type="button" className="stamp-button" onClick={() => void answer("GENUINE")}>
              Yes, mark as genuine
            </button>
            <button type="button" className="stamp-button text-stop" onClick={() => void answer("FRAUD")}>
              No, mark as fraud
            </button>
          </div>
          {problem && (
            <p role="alert" className="mt-4 font-bold">
              Not saved: {problem}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function truth(item: Item): string {
  if (item.wasFraud === undefined) return "The answer is saved and cannot be changed.";
  const wasRight = item.wasFraud === (item.review?.verdict === "FRAUD");
  return `${wasRight ? "You were right" : "Not this time"}: in the simulation this payment was ${item.wasFraud ? "fraud" : "genuine"}.`;
}
