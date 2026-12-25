import { type RefObject, useEffect, useState } from "react";
import { PAPER, REPOSITORY, RESULTS } from "../links";
import { useMachineHeight } from "../machine";
import { type Choice, GAME } from "./score";

/** Stands at the bottom of the screen. During the game it has two keys. The way to the review desk is always there. */
export function CardMachine({
  frame,
  game,
  choices,
  onChoose,
}: {
  frame: RefObject<HTMLElement | null>;
  game: RefObject<HTMLElement | null>;
  choices: Choice[];
  onChoose: (choice: Choice) => void;
}) {
  const isInView = useInView(game);
  const isPlaying = isInView && choices.length < GAME.length;
  useMachineHeight(frame);
  return (
    <>
      <div aria-hidden="true" className="machine-back" />
      <aside ref={frame} aria-label="Card machine" className="machine">
        <div className="flex items-center gap-x-3 sm:gap-x-5">
          <p className="led figure grow px-2 text-xl whitespace-nowrap sm:px-3 sm:text-[1.875rem]">
            {isPlaying ? (
              <>
                <span className="max-[23rem]:hidden">Payment </span>
                {choices.length + 1} of {GAME.length}
              </>
            ) : (
              "FraudShield"
            )}
          </p>
          {!isPlaying && (
            <nav aria-label="Main" className="hidden gap-5 md:flex">
              <a className="link hover:bg-white! hover:text-ink!" href={RESULTS}>
                Results
              </a>
              <a className="link hover:bg-white! hover:text-ink!" href={PAPER}>
                Paper
              </a>
              <a className="link hover:bg-white! hover:text-ink!" href={REPOSITORY}>
                Code
              </a>
            </nav>
          )}
          <a className="key shrink-0 px-3 sm:px-4" href="desk.html">
            <span className="max-[27rem]:hidden">Open the </span>
            <span className="max-[27rem]:capitalize">review</span> desk
          </a>
        </div>
        {isPlaying && (
          <div className="mt-3 grid grid-cols-2 gap-3 pb-1 max-[23rem]:text-[0.9375rem] sm:text-lg">
            <button type="button" className="key key-light px-2" onClick={() => onChoose("LET")}>
              Let it through
            </button>
            <button type="button" className="key key-stop px-2" onClick={() => onChoose("STOP")}>
              Stop it
            </button>
          </div>
        )}
      </aside>
    </>
  );
}

/** True until somebody scrolls past the game. */
function useInView(target: RefObject<HTMLElement | null>): boolean {
  const [isInView, setInView] = useState(true);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setInView(entry!.isIntersecting), {
      rootMargin: "-35% 0px 0px 0px",
    });
    watcher.observe(target.current!);
    return () => watcher.disconnect();
  }, [target]);
  return isInView;
}
