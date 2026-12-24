/** The height of one printed line. The paper moves in steps of this size. */
const LINE = 28;

const wantsNoMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let isFeeding: number | undefined;
const stop = () => cancelAnimationFrame(isFeeding!);
for (const event of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(event, stop, { passive: true });

/**
 * Moves the paper out of the machine until this part of it can be read. The page scrolls line by line, like a
 * printer. The visitor can take over at any moment.
 */
export function feed(part: HTMLElement, machine: HTMLElement | null, linesPerSecond: number): void {
  stop();
  const slot = machine && getComputedStyle(machine).position === "fixed" ? machine.offsetHeight : 0;
  // A quick visitor answers while the first paper is still coming out. Measure it where it will lie.
  for (const move of part.closest(".prints")?.getAnimations?.() ?? []) move.finish();
  const { top, bottom } = part.getBoundingClientRect();
  const start = window.scrollY;
  // A long part starts at the top of the screen. The rest of it comes out when somebody scrolls.
  const goal = Math.max(0, start + Math.min(bottom + 20 - (window.innerHeight - slot), top - 12));
  if (wantsNoMotion() || goal <= start) return window.scrollTo(0, goal);
  let begin: number | undefined;
  const print = (now: number) => {
    begin ??= now;
    const lines = Math.floor(((now - begin) / 1000) * linesPerSecond);
    const place = Math.min(goal, start + lines * LINE);
    window.scrollTo(0, place);
    if (place < goal) isFeeding = requestAnimationFrame(print);
  };
  isFeeding = requestAnimationFrame(print);
}
