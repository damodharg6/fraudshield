import { useState } from "react";
import { DESIGN_NOTES, PAPER, PROFILE, REPOSITORY, RESULTS } from "../links";
import { Curves } from "./Curves";
import { LoadResults } from "./LoadResults";
import results from "./results.json";
import { Slips } from "./Slips";
import { Workflow } from "./Workflow";

const { scores, thefts, outcomes, data, load } = results;
const percent = (value: number, digits = 0) => `${(value * 100).toFixed(digits)}%`;

export function Landing() {
  return (
    <div className="mx-auto max-w-[78rem] px-5 sm:px-10">
      <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-6">
        <p className="text-xl font-bold [font-stretch:116%]">FraudShield</p>
        <nav aria-label="Main" className="flex gap-6">
          <a className="link" href={RESULTS}>
            Results
          </a>
          <a className="link" href={PAPER}>
            Paper
          </a>
          <a className="link" href={REPOSITORY}>
            Code on GitHub
          </a>
        </nav>
      </header>
      <main className="space-y-24 pb-24 sm:space-y-32">
        <Hero />
        <Film />
        <Why />
        <Path />
        <Models />
        <LoadResults />
        <Different />
        <Limits />
        <RunIt />
      </main>
      <footer className="border-t-2 border-ink py-8">
        <p>
          A portfolio project by{" "}
          <a className="link" href={PROFILE}>
            Damodhar
          </a>
          . All cards, people and payments are simulated.
        </p>
      </footer>
    </div>
  );
}

function Hero() {
  return (
    <section className="grid items-center gap-12 pt-6 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pt-12">
      <div>
        <h1 className="text-[2.6rem] leading-[1.05] sm:text-6xl">Stops stolen cards while the payment is happening</h1>
        <p className="mt-6 max-w-xl text-xl">
          FraudShield reads a card's last 50 payments and gives the new one a chance of fraud. Then it approves the
          payment, stops it, or asks a person. It always says why.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a className="button text-lg" href="desk.html">
            Open the review desk
          </a>
          <a className="button button-quiet text-lg" href="#film">
            Watch the 1-minute demo
          </a>
        </div>
        <p className="mt-4 max-w-md">Nothing to install. The real model runs in your browser, on simulated payments.</p>
      </div>
      <Slips />
    </section>
  );
}

function Film() {
  return (
    <section id="film" className="scroll-mt-6">
      <h2 className="text-4xl">See it in one minute</h2>
      <p className="mt-3 max-w-2xl">
        A normal payment, a stolen card at night, and a doubtful payment that a person answers. No sound, with captions.
      </p>
      <video
        className="mt-6 aspect-video w-full bg-ink"
        controls
        muted
        playsInline
        preload="none"
        poster="film/poster.jpg?v=rupees"
        aria-label="A one-minute film of the review desk"
      >
        <source src="film/demo.mp4?v=rupees" type="video/mp4" />
        <a href="film/demo.mp4?v=rupees">Download the film</a>
      </video>
    </section>
  );
}

function Why() {
  return (
    <section className="grid gap-12 lg:grid-cols-2 lg:gap-16">
      <div>
        <h2 className="text-4xl">Why it was built</h2>
        <div className="mt-5 space-y-4 text-lg">
          <p>
            A shop cannot wait, so somebody has to say yes or no at once. Stop too little, and stolen cards get used.
            Stop too much, and honest people stand at the till with a card that does not work.
          </p>
          <p>
            Simple rules, such as “ask when a large amount is spent at night”, find {percent(scores.rules.recall)} of
            the fraud. But they also bother {scores.rules.false_alarms_per_1000.toFixed(0)} of every 1,000 honest
            payments. On the same payments, FraudShield finds {percent(scores.mix.recall)} and wrongly stops fewer than
            1 in 1,000.
          </p>
        </div>
      </div>
      <div>
        <h2 className="text-4xl">Who it helps</h2>
        <dl className="mt-5 space-y-5 text-lg">
          <div>
            <dt className="font-bold">Card owners</dt>
            <dd>
              Thefts end early: {percent(thefts.mix.stopped_by_payment_1)} at the first stolen payment and{" "}
              {percent(thefts.mix.stopped_by_payment_2)} by the second.
            </dd>
          </div>
          <div>
            <dt className="font-bold">People who check payments</dt>
            <dd>
              They see only the doubtful ones, about {outcomes.reviews_per_1000_payments.toFixed(0)} in 1,000, with the
              reasons and the card's history next to them.
            </dd>
          </div>
          <div>
            <dt className="font-bold">Teams that build payment systems</dt>
            <dd>A complete, tested example of a system that must not lose, repeat or hold up a decision.</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

const STEPS = [
  {
    name: "Accept",
    what: "The payment API saves the payment and its message together, and answers at once.",
    breaks: "The same payment sent 50 times at the same moment still counts once.",
  },
  {
    name: "Queue",
    what: "Kafka passes the payments on and keeps each card's payments in order.",
    breaks: "Without Kafka, payments are still accepted. They are sent when Kafka is back.",
  },
  {
    name: "Remember",
    what: "Redis holds the card's last 50 payments. From them come 14 facts, such as the usual amount.",
    breaks: "If Redis loses its memory, it is filled again from PostgreSQL.",
  },
  {
    name: "Score",
    what: "A transformer and LightGBM each give a chance of fraud. The two are combined.",
    breaks: "No answer in 150 milliseconds? Then simple rules decide. They can ask a person, but never stop a payment.",
  },
  {
    name: "Decide",
    what: "Approve, ask a person or stop. The decision is saved with its reasons.",
    breaks: "If the service stops halfway, the message is read again. The first decision stays.",
  },
  {
    name: "Review",
    what: "A person answers the doubtful payments, with the reasons and the history in view.",
    breaks: "Each payment gets one answer. The database itself refuses to change the record of it.",
  },
];

function Path() {
  return (
    <section>
      <h2 className="text-4xl">The path of one payment</h2>
      <p className="mt-3 max-w-2xl text-lg">
        Each step has a plan for the day it breaks. Automatic tests check every one of these plans.
      </p>
      <div className="sheet sheet-APPROVE mt-8 px-5 pb-4 sm:px-8">
        <div aria-hidden="true" className="hidden gap-8 py-3 font-bold md:grid md:grid-cols-[10rem_1fr_1fr]">
          <span />
          <span>What happens</span>
          <span>When something goes wrong</span>
        </div>
        <ol>
          {STEPS.map((step, index) => (
            <li
              key={step.name}
              className="grid gap-x-8 gap-y-2 border-t-2 border-ink py-5 first:border-t-0 md:grid-cols-[10rem_1fr_1fr] md:first:border-t-2"
            >
              <h3 className="text-2xl">
                <span className="number">{index + 1}</span> {step.name}
              </h3>
              <p>{step.what}</p>
              <p className="border-l-4 border-carbon pl-3 md:border-l-0 md:pl-0">
                <span className="font-semibold md:hidden">When something goes wrong: </span>
                {step.breaks}
              </p>
            </li>
          ))}
        </ol>
      </div>
      <p className="mt-5">
        Java 25, Spring Boot, Kafka, Redis, PostgreSQL, Python, PyTorch and React. The{" "}
        <a className="link" href={DESIGN_NOTES}>
          design notes
        </a>{" "}
        explain each big choice and what it costs.
      </p>
    </section>
  );
}

const ROWS = [
  { name: "Simple rules", score: scores.rules },
  { name: "Logistic regression", score: scores.baseline },
  { name: "LightGBM", score: scores.lightgbm },
  { name: "Transformer", score: scores.transformer },
  { name: "Both together", score: scores.mix },
];

function Models() {
  return (
    <section>
      <h2 className="text-4xl">Two models, one answer</h2>
      <div className="mt-5 grid gap-x-16 gap-y-4 text-lg lg:grid-cols-2">
        <p>
          <strong>The transformer reads the order.</strong> It takes the last 50 payments and the new one like words in
          a sentence, and learns which “sentences” end in fraud. It is small, with 105,249 weights, so it answers
          quickly.
        </p>
        <p>
          <strong>LightGBM reads the facts.</strong> It looks at 14 numbers about this one payment: how large, how far
          from home, how unusual for this card. Its answer can be explained, so the reasons on the slip come from it.
        </p>
      </div>
      <div className="sheet sheet-APPROVE mt-8 grid gap-x-12 gap-y-8 px-5 pb-8 sm:px-8 lg:grid-cols-[1.25fr_1fr]">
        <div className="pt-5">
          <Curves />
        </div>
        <div className="pt-5">
          <h3 className="text-xl">On three months the models never saw</h3>
          <table className="number mt-4 w-full text-left">
            <thead>
              <tr className="align-bottom text-sm">
                <th scope="col" className="pb-2">
                  Model
                </th>
                <th scope="col" className="pb-2 pl-3 text-right">
                  Fraud found
                </th>
                <th scope="col" className="pb-2 pl-3 text-right">
                  Honest payments stopped, per 1,000
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(({ name, score }) => (
                <tr key={name} className="border-t border-line last:font-bold">
                  <th scope="row" className="py-2.5 font-[inherit]">
                    {name}
                  </th>
                  <td className="py-2.5 pl-3 text-right">{percent(score.recall)}</td>
                  <td className="py-2.5 pl-3 text-right">{score.false_alarms_per_1000.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-5">
            {data.test.payments.toLocaleString("en-US")} payments, {data.test.fraud.toLocaleString("en-US")} of them
            fraud. The models learned from earlier months only.{" "}
            <a className="link" href={RESULTS}>
              All results
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}

function Different() {
  const { runs, accepted, lost } = load.all_runs;
  return (
    <section>
      <h2 className="text-4xl">What is different here</h2>
      <dl className="mt-6 grid max-w-5xl gap-x-16 gap-y-8 text-lg md:grid-cols-2">
        <div>
          <dt className="text-xl font-bold">Its bad days were measured</dt>
          <dd className="mt-1">
            Many fraud projects stop at the score of the model. Here four parts were killed while payments kept coming,
            in {runs} separate runs. Of {accepted.toLocaleString("en-US")} accepted payments, {lost || "none"} were lost.
          </dd>
        </div>
        <div>
          <dt className="text-xl font-bold">Without the model, nobody is blocked</dt>
          <dd className="mt-1">
            The backup rules may only ask a person. If they could block, they would refuse{" "}
            {scores.rules.false_alarms_per_1000.toFixed(0)} of every 1,000 honest payments. The model refuses fewer than
            one.
          </dd>
        </div>
        <div>
          <dt className="text-xl font-bold">The same answer everywhere</dt>
          <dd className="mt-1">
            The 14 facts are worked out in Python, in Java and on this website, and tests compare all three. The chance
            from the live model differs from training by less than 0.000001.
          </dd>
        </div>
        <div>
          <dt className="text-xl font-bold">The simulator was repaired first</dt>
          <dd className="mt-1">
            In the public simulator, honest payments from October to December came from only three kinds of shop. A model
            would learn the calendar and not fraud. This and two other faults were found and fixed.
          </dd>
        </div>
      </dl>
      <p className="mt-8 max-w-3xl text-lg">
        Each building block is well known. Our paper compares FraudShield with five published ones, and none of the five
        reports what happens when a part is killed.
      </p>
      <a className="button mt-5 inline-block" href={PAPER}>
        Read the paper (PDF)
      </a>
      <p className="mt-3">Written in the IEEE format. It has not been reviewed or published by a journal.</p>
    </section>
  );
}

function Limits() {
  return (
    <section>
      <h2 className="text-4xl">What it cannot do</h2>
      <ul className="mt-5 grid max-w-5xl gap-x-16 gap-y-5 text-lg md:grid-cols-2">
        <li>
          The payments are simulated, with American spending habits and every dollar turned into ₹90. Real thieves also
          change what they do, so real fraud is harder to find.
        </li>
        <li>
          The limit for stopping was set so that 90% of the stopped payments are fraud. In later months it was{" "}
          {percent(scores.mix.precision)}. It has to be checked and set again from time to time.
        </li>
        <li>
          {percent(outcomes.fraud_missed, 1)} of the fraud is approved. The first payment after a theft is the hardest
          one to notice.
        </li>
        <li>The review desk has no login. A real one needs accounts and permissions before people can use it.</li>
      </ul>
    </section>
  );
}

const COMMANDS = [
  { type: `git clone ${REPOSITORY}.git`, does: "Gets the code." },
  { type: "cd fraudshield", does: "Goes into its folder." },
  { type: "make up", does: "Builds and starts every part of the drawing. The first time takes a few minutes." },
  { type: "make demo", does: "Sends the payments of 24 simulated cards, so the desk has work." },
];

function RunIt() {
  const [message, setMessage] = useState<string | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(COMMANDS.map((command) => command.type).join("\n"));
      setMessage("Copied");
    } catch {
      setMessage("Select and copy them by hand");
    }
  }

  return (
    <section>
      <h2 className="text-4xl">Run the whole system</h2>
      <p className="mt-3 max-w-2xl text-lg">
        The desk on this site has only the model. On your own computer you get everything in this drawing. The numbers
        are the six steps from “The path of one payment”.
      </p>
      <div className="mt-10">
        <Workflow />
      </div>
      <div className="sheet sheet-APPROVE mt-12 px-5 pb-6 sm:px-8">
        <dl>
          {COMMANDS.map(({ type, does }) => (
            <div key={type} className="grid gap-x-8 border-b border-line py-4 lg:grid-cols-[1.2fr_1fr]">
              <dt className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{type}</dt>
              <dd>{does}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4">
          Then open the review desk at <strong className="break-words">http://127.0.0.1:8022</strong>. You need Docker,
          Python 3 and make.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" className="button" onClick={() => void copy()}>
            {message ?? "Copy the commands"}
          </button>
          <span role="status" className="sr-only">
            {message}
          </span>
          <a className="button button-quiet" href="desk.html">
            Open the review desk here instead
          </a>
        </div>
      </div>
    </section>
  );
}
