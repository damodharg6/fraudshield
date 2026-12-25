import { type FormEvent, useRef, useState } from "react";
import { useMachineHeight } from "../machine";
import type { Card, FraudSystem, Item, NewPayment } from "./system";
import { CATEGORIES, categoryName, money } from "./words";

interface Draft {
  amount: string;
  category: string;
  hour: number;
  km: number;
}

const IDEAS: { name: string; draft: (card: Card) => Draft }[] = [
  {
    name: "Usual groceries",
    draft: (card) => ({ amount: rupees(card.usualPaise), category: "grocery_pos", hour: 12, km: 8 }),
  },
  { name: "₹85,500 online at night", draft: () => ({ amount: "85500", category: "shopping_net", hour: 23, km: 40 }) },
  { name: "₹28,800 of groceries at 2 am", draft: () => ({ amount: "28800", category: "grocery_pos", hour: 2, km: 70 }) },
];

const rupees = (paise: number) => (paise / 100).toFixed(2);

/** Makes a payment. It stands at the bottom of the screen and prints the receipt upwards. */
export function CardMachine({ system, onPaid }: { system: FraudSystem; onPaid: (item: Item) => void }) {
  const [card, setCard] = useState(system.cards[0]!);
  const [draft, setDraft] = useState<Draft>(IDEAS[1]!.draft(card));
  const [isSending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const [isUnfolded, setUnfolded] = useState(false); // on a small screen the keys are folded away
  const frame = useRef<HTMLFormElement>(null);
  useMachineHeight(frame);
  const change = (part: Partial<Draft>) => setDraft({ ...draft, ...part });

  async function pay(event: FormEvent) {
    event.preventDefault();
    const paise = Math.round(Number(draft.amount) * 100);
    if (!(paise > 0)) return setProblem("Enter an amount above 0, for example 500.00.");
    setProblem("");
    setSending(true);
    try {
      const payment: NewPayment = { card, paise, category: draft.category, hour: draft.hour, kmFromHome: draft.km };
      onPaid(await system.pay(payment));
      setUnfolded(false);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <div aria-hidden="true" className="machine-back" />
      <form
        ref={frame}
        id="machine"
        aria-labelledby="machine-name"
        onSubmit={(event) => void pay(event)}
        noValidate
        className="machine"
        data-unfolded={isUnfolded}
      >
        <div className="flex items-center gap-3 desk:sr-only">
          <h2 id="machine-name" className="led figure grow text-xl">
            Card machine
          </h2>
          <button
            type="button"
            className="key desk:hidden"
            aria-expanded={isUnfolded}
            onClick={() => setUnfolded(!isUnfolded)}
          >
            {isUnfolded ? "Close" : "Make a payment"}
          </button>
        </div>
        <div className="machine-keys">
          <label className="led amount">
            Amount in rupees
            <span className="figure flex text-[2.5rem] min-[80rem]:max-[88rem]:text-[1.875rem]">
              <span aria-hidden="true">₹</span>
              <input
                className="w-full min-w-0 outline-offset-0"
                inputMode="decimal"
                autoComplete="off"
                value={draft.amount}
                onChange={(event) => change({ amount: event.target.value })}
              />
            </span>
          </label>
          <div className="ideas" role="group" aria-label="Ready-made payments">
            {IDEAS.map((idea) => (
              <button key={idea.name} type="button" className="key px-3 py-2" onClick={() => setDraft(idea.draft(card))}>
                {idea.name}
              </button>
            ))}
          </div>
          <div className="settings">
            <label className="card">
              Card
              <select
                className="field"
                value={card.id}
                onChange={(event) => setCard(system.cards.find((other) => other.id === event.target.value)!)}
              >
                {system.cards.map((other) => (
                  <option key={other.id} value={other.id}>
                    {other.id}, usually {money(other.usualPaise)}
                  </option>
                ))}
              </select>
            </label>
            <label className="shop">
              Kind of shop
              <select
                className="field"
                value={draft.category}
                onChange={(event) => change({ category: event.target.value })}
              >
                {CATEGORIES.map((code) => (
                  <option key={code} value={code}>
                    {categoryName(code)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Time (UTC): {String(draft.hour).padStart(2, "0")}:00
              <input
                type="range"
                min="0"
                max="23"
                value={draft.hour}
                onChange={(event) => change({ hour: Number(event.target.value) })}
              />
            </label>
            <label>
              From home: {draft.km} km
              <input
                type="range"
                min="0"
                max="150"
                value={draft.km}
                onChange={(event) => change({ km: Number(event.target.value) })}
              />
            </label>
          </div>
          <button type="submit" className="key key-pay text-xl" disabled={isSending}>
            {isSending ? "Deciding…" : "Pay"}
          </button>
        </div>
        {problem && (
          <p role="alert" className="mt-3 font-bold text-led">
            {problem}
          </p>
        )}
      </form>
    </>
  );
}
