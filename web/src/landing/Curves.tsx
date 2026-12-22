import { type PointerEvent, useState } from "react";
import results from "./results.json";

const LINES = [
  { name: "Both together", values: results.curves.mix, color: "var(--color-line-1)" },
  { name: "Transformer", values: results.curves.transformer, color: "var(--color-line-2)" },
  { name: "LightGBM", values: results.curves.lightgbm, color: "var(--color-line-3)" },
  { name: "Logistic regression", values: results.curves.baseline, color: "var(--color-line-4)" },
];
const RECALL = results.curves.recall;
const BOX = { left: 46, top: 12, width: 560, height: 300 };
const x = (recall: number) => BOX.left + recall * BOX.width;
const y = (precision: number) => BOX.top + (1 - precision) * BOX.height;
const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Higher and further right is better: more fraud found, and fewer honest people stopped. */
export function Curves() {
  const [index, setIndex] = useState<number | null>(null);

  function follow(event: PointerEvent<SVGSVGElement>) {
    const place = event.currentTarget.getBoundingClientRect();
    const wide = BOX.left + BOX.width + 14;
    const recall = (((event.clientX - place.left) / place.width) * wide - BOX.left) / BOX.width;
    setIndex(Math.round(Math.min(Math.max(recall, 0), 1) * (RECALL.length - 1)));
  }

  return (
    <figure>
      <figcaption>
        <h3 className="text-xl">How many of the stopped payments really are fraud?</h3>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {LINES.map((line) => (
            <li key={line.name} className="flex items-center gap-2">
              <span aria-hidden="true" className="h-1 w-6" style={{ background: line.color }} />
              {line.name}
              {index !== null && <strong className="number">{percent(line.values[index]!)}</strong>}
            </li>
          ))}
        </ul>
        <p className="number mt-1 min-h-6 text-sm">
          {index === null
            ? "Move over the chart to read the numbers."
            : `When ${percent(RECALL[index]!)} of the fraud is found:`}
        </p>
      </figcaption>
      <svg
        viewBox={`0 0 ${BOX.left + BOX.width + 14} ${BOX.top + BOX.height + 48}`}
        className="mt-2 w-full touch-pan-y"
        role="img"
        aria-label="Precision and share of fraud found for four models. The table next to it has the same comparison."
        onPointerMove={follow}
        onPointerLeave={() => setIndex(null)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((mark) => (
          <g key={mark} className="number fill-ink text-[13px]">
            <line x1={BOX.left} x2={BOX.left + BOX.width} y1={y(mark)} y2={y(mark)} className="stroke-line" />
            <text x={BOX.left - 8} y={y(mark) + 4} textAnchor="end">
              {percent(mark)}
            </text>
            <text x={x(mark)} y={y(0) + 20} textAnchor="middle">
              {percent(mark)}
            </text>
          </g>
        ))}
        <text x={x(0.5)} y={y(0) + 42} textAnchor="middle" className="fill-ink text-[13px]">
          Share of the fraud that is found
        </text>
        {LINES.toReversed().map((line) => (
          <polyline
            key={line.name}
            points={RECALL.map((recall, i) => `${x(recall)},${y(line.values[i]!)}`).join(" ")}
            fill="none"
            strokeWidth="2.5"
            strokeLinejoin="round"
            style={{ stroke: line.color }}
          />
        ))}
        {index !== null && (
          <g>
            <line x1={x(RECALL[index]!)} x2={x(RECALL[index]!)} y1={BOX.top} y2={y(0)} className="stroke-ink" />
            {LINES.map((line) => (
              <circle
                key={line.name}
                cx={x(RECALL[index]!)}
                cy={y(line.values[index]!)}
                r="5"
                className="stroke-white-sheet"
                strokeWidth="2"
                style={{ fill: line.color }}
              />
            ))}
          </g>
        )}
      </svg>
    </figure>
  );
}
