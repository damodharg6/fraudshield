import { features, HISTORY, type Payment, type Place, steps } from "../model/features";
import { Model, type Reason } from "../model/model";
import { awayFrom, getSample, type Sample, toCards } from "./sample";
import type { Card, FeatureValues, FraudSystem, Item, NewPayment, Outcome, Show, Verdict } from "./system";

interface Known extends Payment {
  item: Item;
}

const DAY = 24 * 3_600_000;

/** The whole system inside the browser: simulated cards, the real model, and nothing leaves the page. */
export class PracticeSystem implements FraudSystem {
  readonly isPractice = true;
  readonly cutoffs;
  readonly cards: Card[];
  private readonly payments = new Map<string, Known[]>(); // by card, oldest first
  private readonly categories: string[];
  private count = 0;

  private constructor(
    private readonly model: Model,
    sample: Sample,
  ) {
    this.cutoffs = { reviewFrom: model.settings.review_from, blockFrom: model.settings.block_from };
    this.categories = sample.categories;
    this.cards = toCards(sample);
  }

  static async open(): Promise<PracticeSystem> {
    const [model, sample] = await Promise.all([Model.load("model/"), getSample()]);
    const system = new PracticeSystem(model, sample);
    for (const card of sample.cards) {
      const home = { lat: card.home[0], long: card.home[1] };
      for (const [id, paidAtMs, paise, category, merchant, lat, long, fraud] of card.payments)
        system.decide(card.id, home, { paidAtMs, paise, category, lat, long }, id, merchant, fraud === 1);
      await new Promise((resolve) => setTimeout(resolve)); // let the page breathe between two cards
    }
    return system;
  }

  async list(show: Show): Promise<Item[]> {
    const wanted = (item: Item) =>
      show === "all" ||
      (show === "blocked" ? item.decision.outcome === "BLOCK" : item.decision.outcome === "REVIEW" && !item.review);
    // The first 50 payments of each card are only its history.
    return [...this.payments.values()]
      .flatMap((known) => known.slice(HISTORY))
      .sort((a, b) => b.paidAtMs - a.paidAtMs)
      .map((known) => known.item)
      .filter(wanted)
      .slice(0, 100);
  }

  async find(paymentId: string): Promise<Item> {
    return this.get(paymentId).item;
  }

  async before(paymentId: string): Promise<Item[]> {
    const known = this.payments.get(this.get(paymentId).item.decision.cardId)!;
    const index = known.findIndex((past) => past.item.decision.paymentId === paymentId);
    return known
      .slice(Math.max(0, index - HISTORY), index)
      .map((past) => past.item)
      .reverse();
  }

  async review(paymentId: string, verdict: Verdict, note: string): Promise<void> {
    const known = this.get(paymentId);
    known.item = { ...known.item, review: { verdict, reviewer: "You", note, reviewedAt: new Date().toISOString() } };
  }

  async pay({ card, paise, category, hour, kmFromHome }: NewPayment): Promise<Item> {
    const last = this.payments.get(card.id)!.at(-1)!.paidAtMs;
    const place = awayFrom(card.home, kmFromHome);
    const payment = { paidAtMs: nextTime(last, hour), paise, category: this.categories.indexOf(category), ...place };
    return this.decide(card.id, card.home, payment, `practice-${++this.count}`, "Your test shop");
  }

  private decide(cardId: string, home: Place, now: Payment, paymentId: string, merchant: string, wasFraud?: boolean) {
    const known = this.payments.get(cardId) ?? [];
    const history = known.slice(-HISTORY);
    const values = features(now, home, history);
    // The history of a card is given, so only later payments need a decision.
    const isHistory = known.length < HISTORY;
    const chance = isHistory ? 0 : this.model.chance(values, steps(home, known).slice(-HISTORY));
    const { model } = this;
    let reasons: Reason[] | undefined;
    const outcome: Outcome =
      chance >= this.cutoffs.blockFrom ? "BLOCK" : chance >= this.cutoffs.reviewFrom ? "REVIEW" : "APPROVE";
    const item: Item = {
      decision: {
        paymentId,
        cardId,
        paidAt: new Date(now.paidAtMs).toISOString(),
        amountPaise: now.paise,
        category: this.categories[now.category]!,
        merchant,
        outcome,
        chance,
        version: this.model.settings.version,
        // Worked out when somebody opens the payment, so the desk starts quickly.
        get reasons() {
          return (reasons ??= model.reasons(values, chance));
        },
        features: toNames(values),
      },
      review: null,
      wasFraud,
    };
    this.payments.set(cardId, [...known, { ...now, item }]);
    return item;
  }

  private get(paymentId: string): Known {
    for (const known of this.payments.values()) {
      const found = known.find((past) => past.item.decision.paymentId === paymentId);
      if (found) return found;
    }
    throw new Error(`There is no payment ${paymentId}`);
  }
}

/** The next moment after the card's last payment at which a clock in UTC shows this hour. */
export function nextTime(lastMs: number, hour: number): number {
  const soon = lastMs + 4 * 60_000;
  if (new Date(soon).getUTCHours() === hour) return soon;
  const sameDay = Math.floor(soon / DAY) * DAY + hour * 3_600_000 + 7 * 60_000;
  return sameDay > soon ? sameDay : sameDay + DAY;
}

function toNames(v: number[]): FeatureValues {
  const [amountPaise, category, hourUtc, weekday, homeDistanceKm, secondsSinceLast, lastDistanceKm] = v as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const [payments1h, payments24h, spent24hPaise, meanAmountPaise, amountToMean, categoryPayments, categoryMeanPaise] =
    v.slice(7) as [number, number, number, number, number, number, number];
  return {
    amountPaise,
    category,
    hourUtc,
    weekday,
    homeDistanceKm,
    secondsSinceLast,
    lastDistanceKm,
    payments1h,
    payments24h,
    spent24hPaise,
    meanAmountPaise,
    amountToMean,
    categoryPayments,
    categoryMeanPaise,
  };
}
