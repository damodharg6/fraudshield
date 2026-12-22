import type { Item } from "./system";
import { fact } from "./words";

export function Reasons({ item }: { item: Item }) {
  const { reasons, features } = item.decision;
  if (reasons.length === 0) return <p>Nothing unusual, so there are no reasons to show.</p>;
  const most = Math.max(...reasons.map((reason) => Math.abs(reason.weight ?? 0)));
  return (
    <ul className="space-y-3">
      {reasons.map(({ feature, weight }) => (
        <li key={feature}>
          <p>{fact(feature, features, item.decision)}</p>
          {weight !== null && (
            <p className="flex items-center gap-2 text-sm">
              <span
                aria-hidden="true"
                className={`h-2.5 ${weight > 0 ? "bg-stop" : "border-2 border-ink bg-white-sheet"}`}
                style={{ width: `${Math.max(3, (Math.abs(weight) / most) * 45)}%` }}
              />
              {weight > 0 ? "points to fraud" : "points away from fraud"}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
