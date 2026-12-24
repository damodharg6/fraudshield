/** Reads the text file that LightGBM saves, and works out a score and the reasons for it. */

interface Tree {
  feature: number[];
  threshold: number[];
  isCategory: boolean[];
  left: number[]; // a negative number n is leaf ~n
  right: number[];
  leaf: number[];
  leafCount: number[];
  nodeCount: number[];
  categoryStart: number[];
  categoryBits: number[];
}

export class Trees {
  private readonly trees: Tree[];

  constructor(text: string) {
    this.trees = text.split("\nTree=").slice(1).map(parse);
  }

  /** In log-odds. 0 means 50%. */
  score(values: number[]): number {
    let total = 0;
    for (const tree of this.trees) {
      let node = tree.feature.length ? 0 : -1;
      while (node >= 0) node = goesLeft(tree, node, values) ? tree.left[node]! : tree.right[node]!;
      total += tree.leaf[~node]!;
    }
    return total;
  }

  /** How much each feature moved the score up or down (SHAP values, the "Tree SHAP" method). */
  reasons(values: number[]): number[] {
    const moved = values.map(() => 0);
    for (const tree of this.trees) if (tree.feature.length) explain(tree, values, moved, 0, [], 1, 1, -1);
    return moved;
  }
}

function parse(text: string): Tree {
  const lines = new Map(text.split("\n").map((line) => line.split("=") as [string, string]));
  const list = (name: string) => (lines.get(name) ?? "").split(" ").filter(Boolean).map(Number);
  return {
    feature: list("split_feature"),
    threshold: list("threshold"),
    isCategory: list("decision_type").map((type) => (type & 1) === 1),
    left: list("left_child"),
    right: list("right_child"),
    leaf: list("leaf_value"),
    leafCount: list("leaf_count"),
    nodeCount: list("internal_count"),
    categoryStart: list("cat_boundaries"),
    categoryBits: list("cat_threshold"),
  };
}

function goesLeft(tree: Tree, node: number, values: number[]): boolean {
  const value = values[tree.feature[node]!]!;
  const threshold = tree.threshold[node]!;
  if (!tree.isCategory[node]) return value <= threshold;
  // The categories that go left are the 1-bits of one or more whole numbers.
  const word = tree.categoryStart[threshold]! + (value >> 5);
  return word < tree.categoryStart[threshold + 1]! && ((tree.categoryBits[word]! >>> (value & 31)) & 1) === 1;
}

/** One split on the way to a leaf: how often we get there without and with knowing the feature. */
interface Part {
  feature: number;
  without: number;
  known: number;
  weight: number;
}

function explain(
  tree: Tree,
  values: number[],
  moved: number[],
  node: number,
  parentPath: Part[],
  without: number,
  known: number,
  feature: number,
): void {
  let path = extend(parentPath, without, known, feature);
  if (node < 0) {
    for (let i = 1; i < path.length; i++) {
      const part = path[i]!;
      const weight = remove(path, i).reduce((total, other) => total + other.weight, 0);
      moved[part.feature]! += weight * (part.known - part.without) * tree.leaf[~node]!;
    }
    return;
  }
  const isLeft = goesLeft(tree, node, values);
  const taken = isLeft ? tree.left[node]! : tree.right[node]!;
  const other = isLeft ? tree.right[node]! : tree.left[node]!;
  const count = (n: number) => (n < 0 ? tree.leafCount[~n]! : tree.nodeCount[n]!);
  const split = tree.feature[node]!;
  // A feature can split twice on one way. Then the earlier part is taken out and the two are joined.
  const earlier = path.findIndex((part, index) => index > 0 && part.feature === split);
  let before = { without: 1, known: 1 };
  if (earlier > 0) {
    before = path[earlier]!;
    path = remove(path, earlier);
  }
  const share = (n: number) => (before.without * count(n)) / count(node);
  explain(tree, values, moved, taken, path, share(taken), before.known, split);
  explain(tree, values, moved, other, path, share(other), 0, split);
}

function extend(path: Part[], without: number, known: number, feature: number): Part[] {
  const depth = path.length;
  const next = path.map((part) => ({ ...part }));
  next.push({ feature, without, known, weight: depth === 0 ? 1 : 0 });
  for (let i = depth - 1; i >= 0; i--) {
    next[i + 1]!.weight += (known * next[i]!.weight * (i + 1)) / (depth + 1);
    next[i]!.weight = (without * next[i]!.weight * (depth - i)) / (depth + 1);
  }
  return next;
}

/** The opposite of extend, for any part of the path. */
function remove(path: Part[], index: number): Part[] {
  const depth = path.length - 1;
  const { without, known } = path[index]!;
  const next = path.map((part) => ({ ...part }));
  let carried = next[depth]!.weight;
  for (let i = depth - 1; i >= 0; i--) {
    if (known !== 0) {
      const old = next[i]!.weight;
      next[i]!.weight = (carried * (depth + 1)) / ((i + 1) * known);
      carried = old - (next[i]!.weight * without * (depth - i)) / (depth + 1);
    } else {
      next[i]!.weight = (next[i]!.weight * (depth + 1)) / (without * (depth - i));
    }
  }
  for (let i = index; i < depth; i++) {
    const { feature, without, known } = next[i + 1]!;
    Object.assign(next[i]!, { feature, without, known });
  }
  next.pop();
  return next;
}
