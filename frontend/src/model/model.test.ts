import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import examples from "./examples.json";
import { FEATURES, features, HISTORY, type Payment, type Step } from "./features";
import { Model } from "./model";
import { Transformer } from "./transformer";
import { Trees } from "./trees";

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const weights = read("../../public/model/transformer.bin");
const model = new Model(
  JSON.parse(read("../../public/model/model.json").toString()),
  new Trees(read("../../public/model/trees.txt").toString()),
  new Transformer(weights.buffer.slice(weights.byteOffset, weights.byteOffset + weights.length) as ArrayBuffer),
);

test("the browser gives the same chance and the same reasons as Python", () => {
  expect(examples.length).toBe(24);
  for (const example of examples) {
    const history = example.history.map(
      ([paidAtMs, paise, category, secondsSinceLast, homeKm, lastKm]) =>
        ({ paidAtMs, paise, category, secondsSinceLast, homeKm, lastKm }) as Step,
    );
    const chance = model.chance(example.features, history);
    const reasons = model.reasons(example.features, chance);
    expect(Math.abs(chance - example.chance)).toBeLessThan(1e-4);
    expect(reasons.map((reason) => reason.feature)).toEqual(example.reasons.map(([feature]) => feature));
    reasons.forEach((reason, i) => expect(reason.weight).toBeCloseTo(example.reasons[i]![1] as number, 2));
  }
});

test("the browser gives the same features as Python, for 600 payments", () => {
  const [head, ...lines] = read("../../../backend/decision-service/src/test/resources/feature-examples.csv")
    .toString()
    .trim()
    .split("\n");
  expect(head!.endsWith(FEATURES.join(","))).toBe(true);
  const categories = ["entertainment", "food_dining", "gas_transport", "grocery_net", "grocery_pos"].concat(
    ["health_fitness", "home", "kids_pets", "misc_net", "misc_pos", "personal_care"],
    ["shopping_net", "shopping_pos", "travel"],
  );
  const cards = new Map<string, Payment[]>();
  for (const line of lines) {
    const [, card, at, paise, category, homeLat, homeLong, lat, long, ...expected] = line.split(",");
    const past = cards.get(card!) ?? cards.set(card!, []).get(card!)!;
    const now = {
      paidAtMs: Number(at),
      paise: Number(paise),
      category: categories.indexOf(category!),
      lat: Number(lat),
      long: Number(long),
    };
    const home = { lat: Number(homeLat), long: Number(homeLong) };
    features(now, home, past.slice(-HISTORY)).forEach((value, i) => {
      const python = Number(expected[i]);
      expect(Math.abs(value - python), FEATURES[i]).toBeLessThan(1e-8 * Math.max(1, Math.abs(python)));
    });
    past.push(now);
  }
  expect(lines.length).toBe(600);
});
