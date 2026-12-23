import type { Reason } from "../model/model";
import type { Item } from "./system";
import { fact } from "./words";

/** The reasons as lines of the receipt. A longer bar means a stronger reason. */
export function Reasons({ item }: { item: Item }) {
  const { reasons } = item.decision;
  if (reasons.length === 0) return <p>Nothing unusual, so there are no reasons to show.</p>;
  const most = Math.max(...reasons.map((reason) => Math.abs(reason.weight ?? 0)));
  const groups = [
    { name: "Points to fraud", reasons: reasons.filter(({ weight }) => weight !== null && weight > 0) },
    { name: "Points away from fraud", reasons: reasons.filter(({ weight }) => weight !== null && weight <= 0) },
    { name: "Why the rules ask a person", reasons: reasons.filter(({ weight }) => weight === null) },
  ];
  return (
    <div className="space-y-3">
      {groups
        .filter((group) => group.reasons.length > 0)
        .map((group) => (
          <div key={group.name}>
            <h4 className="font-bold">{group.name}</h4>
            <ul>
              {group.reasons.map((reason) => (
                <Row key={reason.feature} item={item} reason={reason} most={most} />
              ))}
            </ul>
          </div>
        ))}
    </div>
  );
}

function Row({ item, reason: { feature, weight }, most }: { item: Item; reason: Reason; most: number }) {
  return (
    <li className="grid grid-cols-[1fr_80px] items-center gap-x-3">
      <span>{fact(feature, item.decision.features, item.decision)}</span>
      {weight !== null && (
        <span
          aria-hidden="true"
          className={`blocks ${weight > 0 ? "" : "opacity-55"}`}
          style={{ width: Math.max(1, Math.round((Math.abs(weight) / most) * 10)) * 8 }}
        />
      )}
    </li>
  );
}
