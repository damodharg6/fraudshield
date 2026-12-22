import { type FormEvent, useState } from "react";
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

export function PayForm({ system, onPaid }: { system: FraudSystem; onPaid: (item: Item) => void }) {
  const [card, setCard] = useState(system.cards[0]!);
  const [draft, setDraft] = useState<Draft>(IDEAS[1]!.draft(card));
  const [isSending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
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
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={(event) => void pay(event)} noValidate className="sheet sheet-APPROVE px-5 pb-6">
      <h2 className="pt-3 text-xl">Make a payment</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {IDEAS.map((idea) => (
          <button
            key={idea.name}
            type="button"
            className="cursor-pointer rounded-[3px] bg-counter px-3 py-1.5 text-sm font-semibold hover:bg-line"
            onClick={() => setDraft(idea.draft(card))}
          >
            {idea.name}
          </button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <label className="col-span-2">
          Card
          <select
            className="field mt-1"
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
        <label>
          Amount in rupees
          <input
            className="field number mt-1"
            inputMode="decimal"
            value={draft.amount}
            onChange={(event) => change({ amount: event.target.value })}
          />
        </label>
        <label>
          Kind of shop
          <select
            className="field mt-1"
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
            className="mt-2 w-full accent-carbon"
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
            className="mt-2 w-full accent-carbon"
            min="0"
            max="150"
            value={draft.km}
            onChange={(event) => change({ km: Number(event.target.value) })}
          />
        </label>
      </div>
      <button type="submit" className="button mt-4 w-full" disabled={isSending}>
        {isSending ? "Deciding…" : "Pay"}
      </button>
      {problem && (
        <p role="alert" className="mt-3 text-sm font-semibold text-stop">
          {problem}
        </p>
      )}
    </form>
  );
}
