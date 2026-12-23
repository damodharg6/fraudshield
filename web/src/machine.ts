import { type RefObject, useLayoutEffect } from "react";

/** Tells the styles how high the card machine is, so nothing ends up behind it. */
export function useMachineHeight(machine: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const watcher = new ResizeObserver(() =>
      document.documentElement.style.setProperty("--machine-height", `${machine.current!.offsetHeight}px`),
    );
    watcher.observe(machine.current!);
    return () => watcher.disconnect();
  }, [machine]);
}
