/** The same features as features.py and FeatureCalculator.java. A test compares all three. */

export const HISTORY = 50;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const EARTH_RADIUS_KM = 6371;

export const FEATURES = [
  "amount_cents",
  "category",
  "hour_utc",
  "weekday",
  "home_distance_km",
  "seconds_since_last",
  "last_distance_km",
  "payments_1h",
  "payments_24h",
  "spent_24h_cents",
  "mean_amount_cents",
  "amount_to_mean",
  "category_payments",
  "category_mean_cents",
] as const;
export type Feature = (typeof FEATURES)[number];

export interface Place {
  lat: number;
  long: number;
}

export interface Payment extends Place {
  paidAtMs: number;
  cents: number;
  category: number;
}

/** What the models need to know about an earlier payment. */
export interface Step {
  paidAtMs: number;
  cents: number;
  category: number;
  secondsSinceLast: number;
  homeKm: number;
  lastKm: number;
}

/** @param history earlier payments of the card, oldest first, at most 50 */
export function features(now: Payment, home: Place, history: Payment[]): number[] {
  const last = history.at(-1);
  const sum = (list: Payment[]) => list.reduce((total, past) => total + past.cents, 0);
  const lastDay = history.filter((past) => past.paidAtMs >= now.paidAtMs - DAY);
  const sameCategory = history.filter((past) => past.category === now.category);
  const mean = last ? sum(history) / history.length : -1;
  return [
    now.cents,
    now.category,
    hour(now.paidAtMs),
    weekday(now.paidAtMs),
    kilometres(home, now),
    last ? Math.floor((now.paidAtMs - last.paidAtMs) / 1000) : -1,
    last ? kilometres(last, now) : -1,
    history.filter((past) => past.paidAtMs >= now.paidAtMs - HOUR).length,
    lastDay.length,
    sum(lastDay),
    mean,
    last ? now.cents / Math.max(mean, 1) : -1,
    sameCategory.length,
    sameCategory.length ? sum(sameCategory) / sameCategory.length : -1,
  ];
}

/** Each earlier payment as the transformer sees it. The first one has no payment before it in our list. */
export function steps(home: Place, history: Payment[]): Step[] {
  return history.map((past, index) => {
    const before = history[index - 1];
    return {
      paidAtMs: past.paidAtMs,
      cents: past.cents,
      category: past.category,
      secondsSinceLast: before ? Math.floor((past.paidAtMs - before.paidAtMs) / 1000) : -1,
      homeKm: kilometres(home, past),
      lastKm: before ? kilometres(before, past) : -1,
    };
  });
}

export const hour = (ms: number) => Math.floor(ms / HOUR) % 24;
/** Monday is 0. 1 January 1970 was a Thursday. */
export const weekday = (ms: number) => (Math.floor(ms / DAY) + 3) % 7;

/** Shortest way over the earth's surface (haversine). */
export function kilometres(from: Place, to: Place): number {
  const radians = Math.PI / 180;
  const phi1 = from.lat * radians;
  const phi2 = to.lat * radians;
  const a =
    Math.sin((phi2 - phi1) / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(((to.long - from.long) * radians) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(a, 1)));
}
