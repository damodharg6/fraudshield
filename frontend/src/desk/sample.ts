import type { Settings } from "../model/model";
import type { Card } from "./system";

/** id, time, paise, category, shop, latitude, longitude, was it fraud, Python's score */
export type SampleRow = [string, number, number, number, string, number, number, 0 | 1, number];

export interface Sample {
  categories: string[];
  cards: { id: string; home: [number, number]; payments: SampleRow[] }[];
}

export async function getJson<T>(path: string): Promise<T> {
  const answer = await fetch(path, { cache: "no-cache" });
  if (!answer.ok) throw new Error(`Could not load ${path}: ${answer.status}`);
  return answer.json() as Promise<T>;
}

export const getSample = () => getJson<Sample>("practice.json");
export const getSettings = () => getJson<Settings>("model/model.json");

export function toCards(sample: Sample): Card[] {
  return sample.cards.map(({ id, home: [lat, long], payments }) => {
    const amounts = payments.map((row) => row[2]).sort((a, b) => a - b);
    return { id, home: { lat, long }, usualPaise: amounts[Math.floor(amounts.length / 2)]! };
  });
}

/** A place this many kilometres north of home. */
export const awayFrom = (home: { lat: number; long: number }, km: number) => ({
  lat: home.lat + km / 111.195,
  long: home.long,
});
