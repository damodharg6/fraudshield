import { type PointerEvent, useState } from "react";
import results from "./results.json";

type Name = "mix" | "transformer" | "lightgbm" | "baseline";
const LINES: { key: Name; name: string; color: string }[] = [
  { key: "mix", name: "Both together", color: "var(--color-ink)" },
  { key: "transformer", name: "Transformer", color: "var(--color-line-2)" },
  { key: "lightgbm", name: "LightGBM", color: "var(--color-line-3)" },
  { key: "baseline", name: "Logistic regression", color: "var(--color-line-4)" },
];
const RECALL = results.curves.recall;
const CLIFF = 57; // where 97% of the fraud is found and the three best lines are furthest apart
const percent = (value: number) => `${Math.round(value * 100)}%`;

interface Size {
  width: number;
  height: number;
  /** The place of each name: a point of the line, and where the text ends. */
  names: Record<Name, { at: number; x: number; y: number }>;
}

const WIDE: Size = {
  width: 640,
  height: 300,
  names: {
    mix: { at: CLIFF, x: 0.8, y: 0.8 },
    transformer: { at: CLIFF, x: 0.8, y: 0.7 },
    lightgbm: { at: CLIFF, x: 0.8, y: 0.5 },
    baseline: { at: 37, x: 0.46, y: 0.45 },
  },
};
const TALL: Size = {
  width: 270,
  height: 250,
  names: {
    mix: { at: CLIFF, x: 0.87, y: 0.89 },
    transformer: { at: CLIFF, x: 0.88, y: 0.75 },
    lightgbm: { at: CLIFF - 1, x: 0.88, y: 0.6 },
    baseline: { at: 40, x: 0.58, y: 0.3 },
  },
};

/** Higher and further right is better: more fraud found, and fewer honest people stopped. */
export function Curves() {
  const [index, setIndex] = useState<number | null>(null);
  return (
    <figure>
      <figcaption>
        <h3 className="text-lg">How many of the stopped payments really are fraud?</h3>
        <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
          {LINES.map((line) => (
            <li key={line.key} className="flex items-center gap-2">
              <span aria-hidden="true" className="h-1 w-6" style={{ background: line.color }} />
              {line.name}
              {index !== null && <strong>{percent(results.curves[line.key][index]!)}</strong>}
            </li>
          ))}
        </ul>
        <p className="mt-1 min-h-6">
          {index === null
            ? "Touch the chart, or move over it, to read the numbers."
            : `When ${percent(RECALL[index]!)} of the fraud is found:`}
        </p>
      </figcaption>
      <Chart size={WIDE} index={index} onIndex={setIndex} className="hidden sm:block" />
      <Chart size={TALL} index={index} onIndex={setIndex} className="sm:hidden" />
    </figure>
  );
}

const LEFT = 48;
const TOP = 12;
const RIGHT = 24;

function Chart({
  size: { width, height, names },
  index,
  onIndex,
  className,
}: {
  size: Size;
  index: number | null;
  onIndex: (index: number | null) => void;
  className: string;
}) {
  const x = (recall: number) => LEFT + recall * width;
  const y = (precision: number) => TOP + (1 - precision) * height;
  const wide = LEFT + width + RIGHT;

  function follow(event: PointerEvent<SVGSVGElement>) {
    const place = event.currentTarget.getBoundingClientRect();
    const recall = (((event.clientX - place.left) / place.width) * wide - LEFT) / width;
    onIndex(Math.round(Math.min(Math.max(recall, 0), 1) * (RECALL.length - 1)));
  }

  return (
    <svg
      viewBox={`0 0 ${wide} ${TOP + height + 50}`}
      className={`mt-3 w-full touch-pan-y ${className}`}
      role="img"
      aria-label="Precision and share of fraud found for four models. The table below has the same comparison."
      onPointerMove={follow}
      onPointerLeave={() => onIndex(null)}
    >
      {[0, 0.25, 0.5, 0.75, 1].map((mark) => (
        <g key={mark} className="fill-ink text-[14px]">
          <line x1={LEFT} x2={LEFT + width} y1={y(mark)} y2={y(mark)} className="stroke-rule" />
          <text x={LEFT - 8} y={y(mark) + 5} textAnchor="end">
            {percent(mark)}
          </text>
          <text x={x(mark)} y={y(0) + 21} textAnchor="middle">
            {percent(mark)}
          </text>
        </g>
      ))}
      <text x={x(0.5)} y={y(0) + 44} textAnchor="middle" className="fill-ink text-[14px]">
        Share of the fraud that is found
      </text>
      {LINES.toReversed().map(({ key, color }) => (
        <polyline
          key={key}
          points={RECALL.map((recall, i) => `${x(recall)},${y(results.curves[key][i]!)}`).join(" ")}
          fill="none"
          strokeWidth={key === "mix" ? 3.5 : 2.5}
          strokeLinejoin="round"
          style={{ stroke: color }}
        />
      ))}
      {index === null &&
        LINES.map(({ key, name, color }) => {
          const { at, x: end, y: level } = names[key];
          const point = { x: x(RECALL[at]!), y: y(results.curves[key][at]!) };
          return (
            <g key={key}>
              <line x1={x(end) + 6} y1={y(level)} x2={point.x} y2={point.y} className="stroke-ink" />
              <circle cx={point.x} cy={point.y} r="4.5" className="stroke-paper" strokeWidth="1.5" style={{ fill: color }} />
              <text x={x(end)} y={y(level) + 5} textAnchor="end" className="fill-ink stroke-paper text-[14px] font-bold [paint-order:stroke]" strokeWidth="4">
                {name}
              </text>
            </g>
          );
        })}
      {index !== null && (
        <g>
          <line x1={x(RECALL[index]!)} x2={x(RECALL[index]!)} y1={TOP} y2={y(0)} className="stroke-ink" />
          {LINES.map(({ key, color }) => (
            <circle
              key={key}
              cx={x(RECALL[index]!)}
              cy={y(results.curves[key][index]!)}
              r="5"
              className="stroke-paper"
              strokeWidth="2"
              style={{ fill: color }}
            />
          ))}
        </g>
      )}
    </svg>
  );
}
