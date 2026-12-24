import type { CSSProperties, ReactNode } from "react";

/** One line of a receipt: name, dots, value. It belongs in a <dl>. */
export function Line({ name, children, className = "" }: { name: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`line ${className}`}>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** A row of holes: here one part of the paper ends and the next one starts. */
export const Perforation = () => <hr className="perforation" />;

export const Staple = ({ className }: { className: string }) => (
  <span aria-hidden="true" className={`staple ${className}`} />
);

/** A wider paper across the roll. side: -1 puts it to the left, 1 to the right. */
export function Slip({
  wide,
  side = 0,
  isStapled,
  className = "",
  children,
}: {
  wide: string;
  side?: -1 | 0 | 1;
  isStapled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`slip ${isStapled ? "pt-9" : ""} ${className}`} style={{ "--wide": wide, "--side": side, "--shift": "9rem" } as CSSProperties}>
      {isStapled && <Staple className={`top-2.5 -rotate-6 ${side === 1 ? "left-8" : "right-8"}`} />}
      {children}
    </div>
  );
}

export const Heading = ({ children }: { children: ReactNode }) => (
  <h2 className="mb-5 text-[1.875rem] sm:text-[2.5rem]">{children}</h2>
);
