/** The whole system in one drawing. The numbers are the six steps of "The path of one payment". */

type Place = [x: number, y: number, width: number, height: number];

interface Box {
  name: string;
  at: Place;
  notes?: string[];
  step?: number;
  look?: "outside" | "doubtful" | "stopped";
  spare?: boolean; // only used when the model does not answer
  upright?: boolean;
}

interface Layout {
  size: [width: number, height: number];
  boxes: Box[];
  arrows: { path: string; both?: boolean; spare?: boolean }[];
  labels: { text: string; x: number; y: number; end?: boolean }[];
}

const WIDE: Layout = {
  size: [1122, 430],
  boxes: [
    { name: "Shop", notes: ["sends a payment"], at: [2, 170, 134, 80], look: "outside" },
    { name: "Payment API", notes: ["saves it once, then", "says “accepted”"], at: [196, 160, 184, 100], step: 1 },
    { name: "Kafka", notes: ["keeps each card's", "payments in order"], at: [440, 160, 150, 100], step: 2 },
    { name: "Redis", notes: ["the last 50 payments"], at: [462, 12, 168, 76], step: 3 },
    { name: "Model service", notes: ["the chance of fraud"], at: [662, 12, 172, 76], step: 4 },
    { name: "Decision service", notes: ["puts it together", "and decides"], at: [650, 160, 190, 100], step: 5 },
    { name: "Simple rules", notes: ["may only ask a person"], at: [880, 12, 196, 76], spare: true },
    { name: "Approved", at: [894, 134, 92, 38] },
    { name: "Doubtful", at: [894, 191, 92, 38], look: "doubtful" },
    { name: "Stopped", at: [894, 248, 92, 38], look: "stopped" },
    { name: "Desk", notes: ["a person", "answers"], at: [1020, 160, 100, 100], step: 6 },
    {
      name: "PostgreSQL",
      notes: ["keeps every payment, decision and answer, and refuses to change a decision"],
      at: [196, 352, 924, 72],
    },
  ],
  arrows: [
    { path: "M136 210H186" },
    { path: "M380 210H430" },
    { path: "M590 210H640" },
    { path: "M840 210H884" },
    { path: "M840 210H862V153H884" },
    { path: "M840 210H862V267H884" },
    { path: "M986 210H1010" },
    { path: "M690 150V120H546V98", both: true },
    { path: "M748 150V98", both: true },
    { path: "M806 160V120H930V98", spare: true },
    { path: "M288 260V342" },
    { path: "M745 260V342" },
    { path: "M1070 260V342" },
  ],
  labels: [
    { text: "no answer in 150 ms", x: 942, y: 114 },
    { text: "payment and message, saved together", x: 300, y: 306 },
    { text: "decision and reasons", x: 757, y: 306 },
    { text: "the answer", x: 1058, y: 312, end: true },
  ],
};

const TALL: Layout = {
  size: [326, 826],
  boxes: [
    { name: "PostgreSQL keeps all of it", at: [2, 96, 34, 726], upright: true },
    { name: "Shop", notes: ["sends a payment"], at: [58, 2, 154, 56], look: "outside" },
    { name: "Payment API", notes: ["saves it once, then", "says “accepted”"], at: [58, 96, 154, 84], step: 1 },
    { name: "Kafka", notes: ["keeps each card's", "payments in order"], at: [58, 220, 154, 84], step: 2 },
    { name: "Redis", notes: ["last 50", "payments"], at: [242, 344, 82, 88], step: 3 },
    { name: "Model", notes: ["chance", "of fraud"], at: [242, 452, 82, 88], step: 4 },
    { name: "Decision service", notes: ["puts it together", "and decides"], at: [58, 344, 154, 304], step: 5 },
    { name: "Rules", notes: ["if no", "answer"], at: [242, 560, 82, 88], spare: true },
    { name: "Approved", at: [58, 690, 82, 34] },
    { name: "Doubtful", at: [150, 690, 82, 34], look: "doubtful" },
    { name: "Stopped", at: [242, 690, 82, 34], look: "stopped" },
    { name: "Review desk", notes: ["a person answers"], at: [114, 764, 154, 58], step: 6 },
  ],
  arrows: [
    { path: "M135 58V86" },
    { path: "M135 180V210" },
    { path: "M135 304V334" },
    { path: "M222 388H232", both: true },
    { path: "M222 496H232", both: true },
    { path: "M212 604H232", spare: true },
    { path: "M135 648V666H99V680" },
    { path: "M135 648V666H191V680" },
    { path: "M135 648V666H283V680" },
    { path: "M191 724V754" },
    { path: "M58 138H46" },
    { path: "M58 496H46" },
    { path: "M114 793H46" },
  ],
  labels: [],
};

export function Workflow() {
  return (
    <figure role="img" aria-label={IN_WORDS}>
      <Drawing layout={WIDE} name="wide" className="hidden md:block" />
      <Drawing layout={TALL} name="tall" className="mx-auto max-w-sm md:hidden" />
    </figure>
  );
}

const IN_WORDS =
  "A shop sends a payment to the payment API. The API saves it in PostgreSQL and passes it on through Kafka. " +
  "The decision service reads the card's last 50 payments from Redis and asks the model service for the chance of " +
  "fraud. If there is no answer in 150 milliseconds, simple rules decide, and they may only ask a person. The payment " +
  "is approved, doubtful or stopped. A person answers the doubtful ones at the review desk. PostgreSQL keeps all of it.";

function Drawing({ layout, name, className }: { layout: Layout; name: string; className: string }) {
  const [width, height] = layout.size;
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} className={`w-full ${className}`}>
      <pattern id={`${name}-lines`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 0V7" className="stroke-rule" strokeWidth="5" />
      </pattern>
      <marker id={`${name}-tip`} viewBox="0 0 8 8" refX="1" refY="4" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">
        <path d="M0 0L8 4L0 8Z" className="fill-ink" />
      </marker>
      {layout.arrows.map(({ path, both, spare }) => (
        <path
          key={path}
          d={path}
          className="fill-none stroke-ink stroke-2"
          strokeDasharray={spare ? "5 5" : undefined}
          markerEnd={`url(#${name}-tip)`}
          markerStart={both ? `url(#${name}-tip)` : undefined}
        />
      ))}
      {layout.labels.map(({ text, x, y, end }) => (
        <text key={text} x={x} y={y} textAnchor={end ? "end" : "start"} className="fill-ink text-[14px]">
          {text}
        </text>
      ))}
      {layout.boxes.map((box) => (
        <Part key={box.name} {...box} lines={`url(#${name}-lines)`} />
      ))}
    </svg>
  );
}

function Part({ name, at: [x, y, width, height], notes = [], step, look, spare, upright, lines }: Box & { lines: string }) {
  const middle = { x: x + width / 2, y: y + height / 2 };
  const first = middle.y + 5 - notes.length * 8.5;
  const place = { x, y, width, height };
  return (
    <g textAnchor="middle" className={look === "stopped" ? "fill-paper" : "fill-ink"}>
      <rect
        {...place}
        className={`stroke-2 ${look === "stopped" ? "fill-stop stroke-stop" : "fill-paper stroke-ink"}`}
        rx={look === "outside" ? 14 : 0}
        strokeDasharray={spare ? "5 5" : undefined}
      />
      {look === "doubtful" && <rect {...place} fill={lines} />}
      <text
        x={middle.x}
        y={first}
        transform={upright ? `rotate(-90 ${middle.x} ${middle.y})` : undefined}
        className={`font-bold ${notes.length ? "text-[15px]" : "text-[14px]"}`}
      >
        {name}
      </text>
      {notes.map((note, index) => (
        <text key={note} x={middle.x} y={first + 19 + index * 17} className="text-[13.5px]">
          {note}
        </text>
      ))}
      {step && (
        <>
          <circle cx={x} cy={y} r="12" className="fill-ink" />
          <text x={x} y={y + 5} className="fill-paper text-[14px] font-bold">
            {step}
          </text>
        </>
      )}
    </g>
  );
}
