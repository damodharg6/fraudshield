import { Fragment, useRef, useState } from "react";
import { categoryName, money, OUTCOME, percent as chanceOf, when } from "../desk/words";
import { DESIGN_NOTES, PAPER, PROFILE, REPOSITORY, RESULTS } from "../links";
import { Heading, Line, Perforation, Slip, Staple } from "../paper";
import { CardMachine } from "./CardMachine";
import { Curves } from "./Curves";
import { Game } from "./Game";
import { type Choice, DOUBTFUL } from "./score";
import { LoadResults } from "./LoadResults";
import results from "./results.json";
import { Workflow } from "./Workflow";

const { scores, thefts, outcomes, data, load } = results;
const percent = (value: number, digits = 0) => `${(value * 100).toFixed(digits)}%`;

/** The whole page is one receipt. It starts with a game and ends torn off, with the commands to run the system. */
export function Landing() {
  const [choices, setChoices] = useState<Choice[]>([]);
  const [top, setTop] = useState<number | null>(null);
  const game = useRef<HTMLDivElement>(null);
  const machine = useRef<HTMLElement>(null);

  function choose(choice: Choice) {
    // The start of the paper stays where it is, so the next payment has to come out of the machine.
    if (top === null) setTop(game.current!.offsetTop);
    setChoices((before) => [...before, choice]);
  }

  return (
    <main className="pb-[calc(var(--machine-height,5rem)+4rem)]">
      <div className="first-screen" style={top === null ? undefined : { display: "block", paddingTop: top }}>
        <div ref={game} className="roll torn-top prints pt-3 pb-5">
          <h1 className="text-[3.125rem] tracking-[-1px] max-[23rem]:text-[2.5rem] sm:text-[4.375rem]">FraudShield</h1>
          <p className="mt-2 sm:text-lg">
            It checks each card payment while it happens, and approves it, stops it or asks a person.
          </p>
          <p className="mt-2 font-bold sm:text-lg">Can you spot the stolen cards? Five payments, two keys.</p>
          <Game choices={choices} machine={machine} />
        </div>
      </div>
      <CardMachine frame={machine} game={game} choices={choices} onChoose={choose} />
      <div className="roll torn-end prints pb-10">
        <Perforation />
        <WhatItDoes />
        <Film />
        <Why />
        <Perforation />
        <WhoItHelps />
        <Perforation />
        <Path />
        <Slip wide="72rem" className="my-14">
          <Workflow />
        </Slip>
        <Models />
        <Perforation />
        <LoadResults />
        <Perforation />
        <Different />
        <Perforation />
        <Limits />
        <Perforation />
        <RunIt />
      </div>
    </main>
  );
}

function WhatItDoes() {
  return (
    <section>
      <Heading>What it does</Heading>
      <p>
        FraudShield reads a card's last 50 payments and gives the new one a chance of fraud. Then it approves the
        payment, stops it, or asks a person. It always says why.
      </p>
      <a className="button mt-6 w-full text-lg" href="desk.html">
        Make your own payment at the review desk
      </a>
      <p className="mt-4">Nothing to install. The real model runs in your browser, on simulated payments.</p>
    </section>
  );
}

function Film() {
  return (
    <Slip wide="58rem" side={1} className="my-14">
      <section id="film">
        <Heading>See it in one minute</Heading>
        <p className="-mt-2 mb-5">
          A normal payment, a stolen card at night, and a doubtful payment that a person answers. No sound, with
          captions.
        </p>
        <video
          className="aspect-video w-full bg-ink"
          controls
          muted
          playsInline
          preload="none"
          poster="film/poster.jpg?v=roll"
          aria-label="A one-minute film of the review desk"
        >
          <source src="film/demo.mp4?v=roll" type="video/mp4" />
          <a href="film/demo.mp4?v=roll">Download the film</a>
        </video>
      </section>
    </Slip>
  );
}

function Why() {
  return (
    <section>
      <Heading>Why it was built</Heading>
      <p>
        A shop cannot wait, so somebody has to say yes or no at once. Stop too little, and stolen cards get used. Stop
        too much, and honest people stand at the till with a card that does not work.
      </p>
      <h3 className="mt-6">Simple rules, such as “ask when a large amount is spent at night”</h3>
      <dl>
        <Line name="Fraud found">{percent(scores.rules.recall)}</Line>
        <Line name="Honest payments bothered, per 1,000">{scores.rules.false_alarms_per_1000.toFixed(0)}</Line>
      </dl>
      <h3 className="mt-5">FraudShield, on the same payments</h3>
      <dl>
        <Line name="Fraud found">{percent(scores.mix.recall)}</Line>
        <Line name="Honest payments stopped, per 1,000">{scores.mix.false_alarms_per_1000.toFixed(1)}</Line>
      </dl>
    </section>
  );
}

function WhoItHelps() {
  return (
    <section>
      <Heading>Who it helps</Heading>
      <h3>Card owners</h3>
      <p>Thefts end early.</p>
      <dl>
        <Line name="Ended at the first stolen payment">{percent(thefts.mix.stopped_by_payment_1)}</Line>
        <Line name="Ended by the second">{percent(thefts.mix.stopped_by_payment_2)}</Line>
      </dl>
      <h3 className="mt-6">People who check payments</h3>
      <p>They see only the doubtful ones, with the reasons and the card's history next to them.</p>
      <dl>
        <Line name="To check, per 1,000 payments">about {outcomes.reviews_per_1000_payments.toFixed(0)}</Line>
      </dl>
      <Doubtful />
      <h3 className="mt-6">Teams that build payment systems</h3>
      <p>A complete, tested example of a system that must not lose, repeat or hold up a decision.</p>
    </section>
  );
}

/** One real doubtful payment, stapled to the roll. On a wide screen it hangs beside it. */
function Doubtful() {
  return (
    <aside
      aria-label="An example of a doubtful payment"
      className="slip mt-6 mb-8 w-full! rotate-[1.2deg] translate-x-0! text-base [left:0] min-[72rem]:absolute! min-[72rem]:[left:calc(100%-1.5rem)] min-[72rem]:-mt-24! min-[72rem]:w-[19rem]!"
    >
      <Staple className="top-3 left-3 -rotate-12" />
      <p className="mt-3 font-bold">{OUTCOME[DOUBTFUL.outcome]}</p>
      <p className="figure text-[2.5rem]">{money(DOUBTFUL.amountPaise)}</p>
      <p>
        {categoryName(DOUBTFUL.category)}, {when(DOUBTFUL.paidAt)}
      </p>
      <dl className="mt-2">
        <Line name="Chance of fraud">{chanceOf(DOUBTFUL.chance)}</Line>
      </dl>
      <p className="mt-2">{DOUBTFUL.why}</p>
    </aside>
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
      <Heading>The path of one payment</Heading>
      <p>
        Each step has a plan for the day it breaks. Automatic tests check every one of these plans.
      </p>
      <ol className="mt-6 space-y-6">
        {STEPS.map((step, index) => (
          <li key={step.name} className="grid grid-cols-[3ch_1fr]">
            <span aria-hidden="true" className="figure text-[1.875rem]">
              {index + 1}
            </span>
            <div>
              <h3 className="text-lg">{step.name}</h3>
              <p>{step.what}</p>
              <p className="mt-1.5">
                <strong>If it goes wrong:</strong> {step.breaks}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-7">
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
      <Heading>Two models, one answer</Heading>
      <p>
        <strong>The transformer reads the order.</strong> It takes the last 50 payments and the new one like words in a
        sentence, and learns which “sentences” end in fraud. It is small, with 105,249 weights, so it answers quickly.
      </p>
      <p className="mt-4">
        <strong>LightGBM reads the facts.</strong> It looks at 14 numbers about this one payment: how large, how far
        from home, how unusual for this card. Its answer can be explained, so the reasons on the receipt come from it.
      </p>
      <Slip wide="50rem" side={-1} isStapled className="my-12">
        <Curves />
      </Slip>
      <h3 className="text-lg">On three months the models never saw</h3>
      <table className="mt-2 w-full text-left">
        <thead>
          <tr className="align-bottom leading-tight">
            <th scope="col" className="pb-2">
              Model
            </th>
            <th scope="col" className="pb-2 pl-2 text-right">
              Fraud found
            </th>
            <th scope="col" className="w-[12ch] pb-2 pl-2 text-right">
              Honest stopped, per 1,000
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(({ name, score }) => (
            <tr
              key={name}
              className="dotted last:border-t-4 last:bg-none last:border-double last:border-ink last:font-bold"
            >
              <th scope="row" className="py-1.5 font-[inherit]">
                {name}
              </th>
              <td className="py-1.5 pl-2 text-right">{percent(score.recall)}</td>
              <td className="py-1.5 pl-2 text-right">{score.false_alarms_per_1000.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-5">
        <Line name="Payments counted">{data.test.payments.toLocaleString("en-US")}</Line>
        <Line name="Fraud among them">{data.test.fraud.toLocaleString("en-US")}</Line>
      </dl>
      <p className="mt-3">
        The models learned from earlier months only.{" "}
        <a className="link" href={RESULTS}>
          All results
        </a>
      </p>
    </section>
  );
}

function Different() {
  const { runs, accepted, lost } = load.all_runs;
  const items = [
    {
      name: "Its bad days were measured",
      text:
        `Many fraud projects stop at the score of the model. Here four parts were killed while payments kept coming, ` +
        `in ${runs} separate runs. Of ${accepted.toLocaleString("en-US")} accepted payments, ${lost || "none"} were lost.`,
    },
    {
      name: "Without the model, nobody is blocked",
      text:
        `The backup rules may only ask a person. If they could block, they would refuse ` +
        `${scores.rules.false_alarms_per_1000.toFixed(0)} of every 1,000 honest payments. The model refuses fewer than one.`,
    },
    {
      name: "The same answer everywhere",
      text:
        "The 14 facts are worked out in Python, in Java and on this website, and tests compare all three. The chance " +
        "from the live model differs from training by less than 0.000001.",
    },
    {
      name: "The simulator was repaired first",
      text:
        "In the public simulator, honest payments from October to December came from only three kinds of shop. A model " +
        "would learn the calendar and not fraud. This and two other faults were found and fixed.",
    },
  ];
  return (
    <section>
      <Heading>What is different here</Heading>
      <dl className="space-y-5">
        {items.map(({ name, text }) => (
          <div key={name}>
            <dt className="font-bold">{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6">
        Each building block is well known. Our paper compares FraudShield with five published ones, and none of the five
        reports what happens when a part is killed.
      </p>
    </section>
  );
}

function Limits() {
  return (
    <section>
      <Heading>What it cannot do</Heading>
      <ul className="space-y-4">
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

/** Lets a long address break after a slash and not in the middle of a word. */
function breakAfterSlash(text: string) {
  return text.split(/(?<=\/)(?=\w)/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}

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
      <Heading>Run the whole system</Heading>
      <p>
        The desk on this site has only the model. On your own computer you get everything in the drawing above, whose
        numbers are the six steps from “The path of one payment”.
      </p>
      <dl className="mt-6 space-y-3">
        {COMMANDS.map(({ type, does }) => (
          <div key={type}>
            <dt className="font-bold">{breakAfterSlash(type)}</dt>
            <dd>{does}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className="button mt-6 w-full" onClick={() => void copy()}>
        {message ?? "Copy the commands"}
      </button>
      <span role="status" className="sr-only">
        {message}
      </span>
      <p className="mt-4">
        Then open the review desk at <strong className="break-words">http://127.0.0.1:8022</strong>. You need Docker,
        Python 3 and make.
      </p>
      <Perforation />
      <dl>
        <Line name="The code">
          <a className="link" href={REPOSITORY}>
            GitHub
          </a>
        </Line>
        <Line name="The paper">
          <a className="link" href={PAPER}>
            Read it (PDF)
          </a>
        </Line>
        <Line name="The review desk">
          <a className="link" href="desk.html">
            Open it here
          </a>
        </Line>
      </dl>
      <p className="mt-4">The paper is written in the IEEE format. It has not been reviewed or published by a journal.</p>
      <footer className="mt-4">
        Developed by{" "}
        <a className="link" href={PROFILE}>
          Giddaluru Damodhar
        </a>
        . All cards, people and payments are simulated.
      </footer>
    </section>
  );
}
