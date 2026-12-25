import { type RefObject, useEffect, useRef } from "react";
import { categoryName, money, OUTCOME, percent, when } from "../desk/words";
import { feed } from "../feed";
import { Line } from "../paper";
import { type Choice, count, type Count, GAME, isRight, ofModel, type Slip } from "./score";
import results from "./results.json";

const DONE: Record<Choice, string> = { LET: "Let through", STOP: "Stopped" };
const fraudPer1000 = (results.data.test.fraud / results.data.test.payments) * 1000;

/** The visitor decides on five real payments. Every answer prints the next payment, and the last one the result. */
export function Game({ choices, machine }: { choices: Choice[]; machine: RefObject<HTMLElement | null> }) {
  const newest = useRef<HTMLDivElement>(null);
  const isOver = choices.length === GAME.length;

  useEffect(() => {
    if (choices.length === 0) return;
    if (isOver) newest.current!.querySelector("h2")!.focus({ preventScroll: true });
    feed(newest.current!, machine.current, isOver ? 11 : 32);
  }, [choices.length, isOver, machine]);

  return (
    <>
      {GAME.slice(0, choices.length + 1).map((slip, index) => (
        <div key={slip.paymentId} ref={!isOver && index === choices.length ? newest : undefined}>
          <Payment slip={slip} number={index + 1} choice={choices[index]} />
        </div>
      ))}
      {isOver && (
        <div ref={newest}>
          <Result choices={choices} />
        </div>
      )}
      <p role="status" className="sr-only">
        {choices.length > 0 && !isOver && inWords(GAME[choices.length]!, choices.length + 1)}
      </p>
    </>
  );
}

const inWords = (slip: Slip, number: number) =>
  `Payment ${number} of ${GAME.length}: ${money(slip.amountPaise)}, ${categoryName(slip.category)}, ${when(slip.paidAt)}. ` +
  `This card usually pays ${money(slip.usualPaise)}.`;

function Payment({ slip, number, choice }: { slip: Slip; number: number; choice?: Choice }) {
  return (
    <section aria-label={`Payment ${number} of ${GAME.length}`}>
      <hr className="perforation my-5" />
      <p>
        Payment {number} of {GAME.length}
      </p>
      <p className="figure text-[3.125rem] max-[23rem]:text-[2.5rem] sm:text-[3.75rem]">{money(slip.amountPaise)}</p>
      <dl className="mt-2">
        <Line name="Shop">{categoryName(slip.category)}</Line>
        <Line name="Time">{when(slip.paidAt)}</Line>
        <Line name="From the owner's home">{slip.homeKm} km</Line>
        <Line name="This card usually pays">{money(slip.usualPaise)}</Line>
        <Line name="In this kind of shop">{money(slip.usualHerePaise)}</Line>
      </dl>
      {/* The stamp has a line of its own, so it never covers an amount. */}
      {choice && (
        <p className="mt-3 flex items-center justify-between pr-2 pb-1">
          Your answer
          <span className={`stamp my-3 text-xl ${choice === "STOP" ? "stamp-BLOCK" : ""}`}>{DONE[choice]}</span>
        </p>
      )}
    </section>
  );
}

function Result({ choices }: { choices: Choice[] }) {
  const you = count(choices, GAME);
  const model = count(GAME.map(ofModel), GAME);
  return (
    <section aria-labelledby="result" className="pb-1">
      <hr className="perforation my-5" />
      <h2 id="result" tabIndex={-1} className="text-[2.5rem] outline-none">
        Your receipt
      </h2>
      <table className="mt-3 w-full text-left leading-snug">
        <thead>
          <tr>
            <th scope="col">You</th>
            <th scope="col">The model</th>
            <th scope="col" className="text-right">
              Truth
            </th>
          </tr>
        </thead>
        {GAME.map((slip, index) => (
          <tbody key={slip.paymentId} className="dotted">
            <tr>
              <th scope="rowgroup" colSpan={3} className="pt-1.5 font-normal">
                {index + 1} {categoryName(slip.category)}, {money(slip.amountPaise)}
              </th>
            </tr>
            <tr className="font-bold">
              <td className="pr-3 pb-1.5">
                <Answer text={DONE[choices[index]!]} right={isRight(choices[index]!, slip)} />
              </td>
              <td className="pb-1.5">
                <Answer
                  text={slip.outcome === "REVIEW" ? "Asked a person" : OUTCOME[slip.outcome]}
                  right={isRight(ofModel(slip), slip)}
                />
              </td>
              <td className="pb-1.5 text-right">{slip.wasFraud ? "Stolen" : "Honest"}</td>
            </tr>
          </tbody>
        ))}
      </table>
      <Totals you={you} model={model} />
      <div className="mt-5 space-y-3">
        <p>{aboutHonest(you)}</p>
        <p>
          {aboutModel(model)} Printed <span className="inverse">white on black</span> means: that decision was wrong.
        </p>
        <details>
          <summary className="link cursor-pointer">Why the model decided so</summary>
          <ol className="mt-3 space-y-3">
            {GAME.map((slip) => (
              <li key={slip.paymentId}>
                <strong>
                  {money(slip.amountPaise)}, chance of fraud {percent(slip.chance)}.
                </strong>{" "}
                {slip.why}
              </li>
            ))}
          </ol>
        </details>
        <p>
          We picked these five to show every kind of answer, also a mistake of the model. {GAME.filter((slip) => slip.wasFraud).length} of
          the {GAME.length} are fraud. In the test months it was about {fraudPer1000.toFixed(0)} of every 1,000, so five
          payments prove nothing. The count of all {results.data.test.payments.toLocaleString("en-US")} is below.
        </p>
      </div>
    </section>
  );
}

function Answer({ text, right }: { text: string; right: boolean | null }) {
  if (right !== false) return text;
  return (
    <span className="inverse">
      {text}
      <span className="sr-only">, wrong</span>
    </span>
  );
}

const TOTALS: { name: string; value: (count: Count) => string }[] = [
  { name: "Right", value: (count) => String(count.right) },
  { name: "Wrong", value: (count) => String(count.wrong) },
  { name: "Asked a person", value: (count) => String(count.asked) },
  { name: "Honest customers stopped", value: (count) => String(count.honestStopped) },
  { name: "Stolen money let through", value: (count) => money(count.stolenLetThroughPaise) },
];

function Totals({ you, model }: { you: Count; model: Count }) {
  return (
    <table className="mt-1 w-full border-t-4 border-double border-ink text-right">
      <thead>
        <tr>
          <td />
          <th scope="col" className="pt-2">
            You
          </th>
          <th scope="col" className="pt-2">
            Model
          </th>
        </tr>
      </thead>
      <tbody>
        {TOTALS.map(({ name, value }) => (
          <tr key={name} className="align-bottom">
            <th scope="row" className="pr-2 text-left font-normal">
              {name}
            </th>
            <td className="font-bold">{value(you)}</td>
            <td className="pl-3 font-bold">{value(model)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function aboutHonest({ honestStopped }: Count): string {
  if (honestStopped === 0)
    return "You stopped no honest customer. A wrong stop would have sent somebody home without their shopping.";
  return honestStopped === 1
    ? "You stopped 1 honest customer. That person goes home without their shopping, and did nothing wrong."
    : `You stopped ${honestStopped} honest customers. They go home without their shopping, and did nothing wrong.`;
}

function aboutModel({ stolenLetThroughPaise, asked }: Count): string {
  return (
    `The model let ${money(stolenLetThroughPaise)} of stolen money through. ` +
    `It may also ask a person, and did so ${asked === 1 ? "once" : `${asked} times`}. You had only two keys.`
  );
}
