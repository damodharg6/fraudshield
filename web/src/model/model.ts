import { type Feature, FEATURES, hour, type Step, weekday } from "./features";
import { Transformer } from "./transformer";
import { Trees } from "./trees";

/** Paise. The same number as MONEY_UNIT in schema.py. */
const MONEY_UNIT = 90;

export interface Settings {
  version: string;
  transformer_share: number;
  review_from: number;
  block_from: number;
}

export interface Reason {
  feature: Feature;
  /** In log-odds. Positive pushes towards fraud. */
  weight: number | null;
}

/** Both models together, exactly like live.py on the server. */
export class Model {
  constructor(
    readonly settings: Settings,
    private readonly trees: Trees,
    private readonly transformer: Transformer,
  ) {}

  static async load(folder: string): Promise<Model> {
    const get = async (name: string) => {
      // Asks if the saved copy is still the newest, so files of two versions are never mixed.
      const answer = await fetch(folder + name, { cache: "no-cache" });
      if (!answer.ok) throw new Error(`Could not load ${name}: ${answer.status}`);
      return answer;
    };
    const [settings, trees, weights] = await Promise.all([
      get("model.json").then((answer) => answer.json()),
      get("trees.txt").then((answer) => answer.text()),
      get("transformer.bin").then((answer) => answer.arrayBuffer()),
    ]);
    return new Model(settings, new Trees(trees), new Transformer(weights));
  }

  chance(values: number[], history: Step[]): number {
    const steps = [...history, newestStep(values)];
    const sequence = this.transformer.chance(
      steps.map(stepNumbers),
      steps.map((step) => step.category),
    );
    const share = this.settings.transformer_share;
    const trees = 1 / (1 + Math.exp(-this.trees.score(values)));
    const both = share * logOdds(sequence) + (1 - share) * logOdds(trees);
    return 1 / (1 + Math.exp(-both));
  }

  /** The strongest reasons. They take longer than the chance, and an approved payment has none. */
  reasons(values: number[], chance: number): Reason[] {
    if (chance < this.settings.review_from) return [];
    return this.trees
      .reasons(values)
      .map((weight, i) => ({ feature: FEATURES[i]!, weight }))
      .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
      .slice(0, 4);
  }
}

function logOdds(chance: number): number {
  const safe = Math.min(Math.max(chance, 1e-7), 1 - 1e-7);
  return Math.log(safe / (1 - safe));
}

/** The payment itself is the last step. Its features already hold the numbers a step needs. */
function newestStep(values: number[]): Step & { hour: number; weekday: number } {
  const value = (name: Feature) => values[FEATURES.indexOf(name)]!;
  return {
    paidAtMs: 0,
    hour: value("hour_utc"),
    weekday: value("weekday"),
    paise: value("amount_paise"),
    category: value("category"),
    secondsSinceLast: value("seconds_since_last"),
    homeKm: value("home_distance_km"),
    lastKm: value("last_distance_km"),
  };
}

/** The same 8 numbers as step_numbers in sequences.py. */
function stepNumbers(step: Step & { hour?: number; weekday?: number }): number[] {
  const hourAngle = (2 * Math.PI * (step.hour ?? hour(step.paidAtMs))) / 24;
  const dayAngle = (2 * Math.PI * (step.weekday ?? weekday(step.paidAtMs))) / 7;
  return [
    Math.log1p(step.paise / MONEY_UNIT) / 2 - 4,
    Math.sin(hourAngle),
    Math.cos(hourAngle),
    Math.sin(dayAngle),
    Math.cos(dayAngle),
    Math.log1p(Math.max(step.secondsSinceLast, 0)) / 4 - 2,
    step.homeKm / 100,
    Math.max(step.lastKm, 0) / 100,
  ];
}
