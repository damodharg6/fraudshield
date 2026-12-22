import type { Reason } from "../model/model";

export type Outcome = "APPROVE" | "REVIEW" | "BLOCK";
export type Verdict = "FRAUD" | "GENUINE";
export type Show = "waiting" | "blocked" | "all";

/** Named as the decision service names them. */
export interface FeatureValues {
  amountCents: number;
  category: number;
  hourUtc: number;
  weekday: number;
  homeDistanceKm: number;
  secondsSinceLast: number;
  lastDistanceKm: number;
  payments1h: number;
  payments24h: number;
  spent24hCents: number;
  meanAmountCents: number;
  amountToMean: number;
  categoryPayments: number;
  categoryMeanCents: number;
}

export interface Decision {
  paymentId: string;
  cardId: string;
  paidAt: string;
  amountCents: number;
  category: string;
  merchant: string;
  outcome: Outcome;
  /** null when the rules decided, because the model did not answer. */
  chance: number | null;
  version: string;
  reasons: Reason[];
  features: FeatureValues;
}

export interface Review {
  verdict: Verdict;
  reviewer: string;
  note: string;
  reviewedAt: string;
}

export interface Item {
  decision: Decision;
  review: Review | null;
  /** Only the practice desk knows what really happened. */
  wasFraud?: boolean;
}

export interface Card {
  id: string;
  home: { lat: number; long: number };
  usualCents: number;
}

export interface NewPayment {
  card: Card;
  cents: number;
  category: string;
  /** Hour of the day in UTC. */
  hour: number;
  kmFromHome: number;
}

/** Everything the desk needs. The server and the practice desk in the browser both offer it. */
export interface FraudSystem {
  readonly isPractice: boolean;
  readonly cutoffs: { reviewFrom: number; blockFrom: number };
  readonly cards: Card[];
  list(show: Show): Promise<Item[]>;
  find(paymentId: string): Promise<Item>;
  before(paymentId: string): Promise<Item[]>;
  review(paymentId: string, verdict: Verdict, note: string): Promise<void>;
  pay(payment: NewPayment): Promise<Item>;
}
