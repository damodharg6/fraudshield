/**
 * The payment transformer in plain TypeScript, so the page needs no machine-learning library.
 * It has the same steps as transformer.py: attention over earlier payments, then a small network, two times.
 */

const WIDTH = 64;
const HEADS = 4;
const LAYERS = 2;
const SIZE = WIDTH / HEADS;

type Row = Float64Array<ArrayBuffer>;

export class Transformer {
  private readonly weights = new Map<string, { shape: number[]; values: Float32Array }>();

  constructor(file: ArrayBuffer) {
    const headLength = new DataView(file).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, headLength)));
    let at = 4 + headLength;
    for (const [name, shape] of head as [string, number[]][]) {
      const length = shape.reduce((product, size) => product * size, 1);
      this.weights.set(name, { shape, values: new Float32Array(file, at, length) });
      at += 4 * length;
    }
  }

  /** The chance of fraud for the newest step. Every step is 8 numbers and a category. */
  chance(numbers: number[][], categories: number[]): number {
    const embedding = this.get("category.weight").values;
    const position = this.get("position").values;
    let rows = numbers.map((step, t) => {
      const category = embedding.subarray(categories[t]! * 16, categories[t]! * 16 + 16);
      return this.linear("enter", Float64Array.of(...step, ...category)).map((v, i) => v + position[t * WIDTH + i]!);
    });
    // Only the newest step gets an answer, so the last layer has to finish only that one.
    for (let layer = 0; layer < LAYERS; layer++) rows = this.block(`blocks.${layer}`, rows, layer === LAYERS - 1);
    const logit = this.linear("leave", this.normal("normal", rows.at(-1)!))[0]!;
    return 1 / (1 + Math.exp(-logit));
  }

  private block(name: string, rows: Row[], onlyNewest: boolean): Row[] {
    const looked = this.lookBack(name, rows, onlyNewest ? rows.length - 1 : 0);
    return looked.map((row) => {
      const inside = this.linear(`${name}.think.0`, this.normal(`${name}.normal_2`, row)).map(gelu);
      return add(row, this.linear(`${name}.think.2`, inside));
    });
  }

  /** Attention: each payment asks which earlier payments matter for it, and takes a mix of them. */
  private lookBack(name: string, rows: Row[], from: number): Row[] {
    const asked = rows.map((row) => this.linear(`${name}.ask`, this.normal(`${name}.normal_1`, row)));
    return rows.slice(from).map((row, index) => {
      const t = from + index;
      const seen = new Float64Array(WIDTH);
      for (let head = 0; head < HEADS; head++) {
        const query = head * SIZE;
        const key = WIDTH + query;
        const value = 2 * WIDTH + query;
        const match = new Float64Array(t + 1); // only this step and earlier ones
        for (let past = 0; past <= t; past++) {
          let sum = 0;
          for (let i = 0; i < SIZE; i++) sum += asked[t]![query + i]! * asked[past]![key + i]!;
          match[past] = sum / Math.sqrt(SIZE);
        }
        const share = softmax(match);
        for (let past = 0; past <= t; past++)
          for (let i = 0; i < SIZE; i++) seen[query + i]! += share[past]! * asked[past]![value + i]!;
      }
      return add(row, this.linear(`${name}.join`, seen));
    });
  }

  private linear(name: string, input: Row): Row {
    const { shape, values } = this.get(`${name}.weight`);
    const bias = this.get(`${name}.bias`).values;
    const [outputs, inputs] = shape as [number, number];
    const output = new Float64Array(outputs);
    for (let o = 0; o < outputs; o++) {
      let sum = bias[o]!;
      for (let i = 0; i < inputs; i++) sum += values[o * inputs + i]! * input[i]!;
      output[o] = sum;
    }
    return output;
  }

  private normal(name: string, row: Row): Row {
    const scale = this.get(`${name}.weight`).values;
    const shift = this.get(`${name}.bias`).values;
    const mean = row.reduce((a, b) => a + b, 0) / row.length;
    const spread = Math.sqrt(row.reduce((a, b) => a + (b - mean) ** 2, 0) / row.length + 1e-5);
    return row.map((value, i) => ((value - mean) / spread) * scale[i]! + shift[i]!);
  }

  private get(name: string) {
    const weight = this.weights.get(name);
    if (!weight) throw new Error(`The model file has no "${name}"`);
    return weight;
  }
}

const add = (a: Row, b: Row): Row => a.map((value, i) => value + b[i]!);

function softmax(row: Row): Row {
  const most = Math.max(...row);
  const powers = row.map((value) => Math.exp(value - most));
  const sum = powers.reduce((a, b) => a + b, 0);
  return powers.map((value) => value / sum);
}

const gelu = (x: number) => 0.5 * x * (1 + erf(x / Math.SQRT2));

/** Error function, right to 7 digits (Numerical Recipes, chapter 6.2). */
function erf(x: number): number {
  const t = 1 / (1 + Math.abs(x) / 2);
  const parts = [
    -1.26551223, 1.00002368, 0.37409196, 0.09678418, -0.18628806, 0.27886807, -1.13520398, 1.48851587, -0.82215223,
    0.17087277,
  ];
  const sum = parts.reduceRight((total, part) => part + t * total, 0);
  const rest = t * Math.exp(-x * x + sum);
  return x >= 0 ? 1 - rest : rest - 1;
}
