import type { Feature } from "../model/features";
import type { Decision, FeatureValues, Outcome } from "./system";

export const OUTCOME: Record<Outcome, string> = {
  APPROVE: "Approved",
  REVIEW: "A person checks",
  BLOCK: "Stopped",
};

const CATEGORY: Record<string, string> = {
  entertainment: "Entertainment",
  food_dining: "Restaurant",
  gas_transport: "Fuel and transport",
  grocery_net: "Groceries, online",
  grocery_pos: "Groceries, in the shop",
  health_fitness: "Health and fitness",
  home: "Home",
  kids_pets: "Children and pets",
  misc_net: "Other, online",
  misc_pos: "Other, in the shop",
  personal_care: "Personal care",
  shopping_net: "Shopping, online",
  shopping_pos: "Shopping, in the shop",
  travel: "Travel",
};
export const CATEGORIES = Object.keys(CATEGORY);
export const categoryName = (code: string) => CATEGORY[code] ?? code;

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const money = (paise: number) =>
  (paise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });

export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

export function percent(chance: number): string {
  if (chance < 0.001) return "less than 0.1%";
  if (chance > 0.999) return "more than 99.9%";
  return `${(chance * 100).toFixed(chance < 0.1 || chance > 0.99 ? 1 : 0)}%`;
}

export function timeSpan(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  if (seconds < 90 * 60) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 36 * 3600) return `${Math.round(seconds / 3600)} hours`;
  return `${Math.round(seconds / 86_400)} days`;
}

const km = (value: number) => `${Math.round(value)} km`;
const times = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Says a feature as a fact about this payment. */
export function fact(feature: Feature, v: FeatureValues, decision: Decision): string {
  const facts: Record<Feature, string> = {
    amount_paise: `The amount is ${money(v.amountPaise)}`,
    category: `The kind of shop: ${categoryName(decision.category).toLowerCase()}`,
    hour_utc: `It happened at ${decision.paidAt.slice(11, 16)} UTC`,
    weekday: `It is a ${DAYS[v.weekday]}`,
    home_distance_km: `The shop is ${km(v.homeDistanceKm)} from the owner's home`,
    seconds_since_last: `The last payment was ${timeSpan(v.secondsSinceLast)} earlier`,
    last_distance_km: `The last shop was ${km(v.lastDistanceKm)} away`,
    payments_1h: `${times(v.payments1h, "payment")} in the hour before`,
    payments_24h: `${times(v.payments24h, "payment")} in the 24 hours before`,
    spent_24h_paise: `${money(v.spent24hPaise)} spent in the 24 hours before`,
    mean_amount_paise: `A usual payment of this card is ${money(v.meanAmountPaise)}`,
    amount_to_mean: `The amount is ${v.amountToMean.toFixed(1)} times the usual one`,
    category_payments: `${times(v.categoryPayments, "earlier payment")} in this kind of shop`,
    category_mean_paise:
      v.categoryMeanPaise < 0
        ? "The card never paid in this kind of shop"
        : `Usually ${money(v.categoryMeanPaise)} in this kind of shop`,
  };
  return facts[feature];
}
