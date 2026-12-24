import { type ReactNode, useCallback, useEffect, useState } from "react";
import { CardMachine } from "./CardMachine";
import { Receipt } from "./Receipt";
import type { FraudSystem, Item, Outcome } from "./system";
import { Trays } from "./Trays";

const REFRESH_MS = 3000;

/** The receipt lies in the middle, the trays with the earlier ones stand around it, the card machine is below. */
export function Desk({ system, children }: { system: FraudSystem; children?: ReactNode }) {
  const [items, setItems] = useState<Record<Outcome, Item[]> | null>(null);
  const [open, setOpen] = useState<Item | null>(null);
  const [newest, setNewest] = useState<string | null>(null); // the payment that was just printed
  const [problem, setProblem] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [waiting, stopped, all] = await Promise.all(
        (["waiting", "blocked", "all"] as const).map((show) => system.list(show)),
      );
      const answered = all!.filter(({ decision, review }) => decision.outcome === "REVIEW" && review);
      const next = {
        REVIEW: [...waiting!, ...answered],
        BLOCK: stopped!,
        APPROVE: all!.filter(({ decision }) => decision.outcome === "APPROVE"),
      };
      setItems(next);
      setOpen((current) => current ?? next.REVIEW[0] ?? all![0] ?? null);
      setProblem("");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }, [system]);

  useEffect(() => {
    void refresh();
    if (system.isPractice) return; // nothing changes there by itself
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [system, refresh]);

  async function afterReview() {
    if (open) setOpen(await system.find(open.decision.paymentId));
    await refresh();
  }

  return (
    <>
      <CardMachine
        system={system}
        onPaid={(item) => {
          setNewest(item.decision.paymentId);
          setOpen(item);
          void refresh();
          showReceipt();
        }}
      />
      <Trays
        items={items}
        open={open}
        onPick={(item) => {
          setNewest(null);
          setOpen(item);
          showReceipt();
        }}
      >
        {children}
      </Trays>
      <div className="receipt-place">
        {problem && (
          <p role="alert" className="mb-6 bg-paper p-4 font-bold">
            The desk cannot reach the system: {problem}
          </p>
        )}
        {open ? (
          <Receipt
            key={open.decision.paymentId}
            item={open}
            system={system}
            isNew={open.decision.paymentId === newest}
            onReviewed={() => void afterReview()}
          />
        ) : (
          items && <p className="py-10 text-center">No receipt yet. Make a payment with the card machine.</p>
        )}
      </div>
    </>
  );
}

/** The next Tab goes to the receipt, and its top is in view. */
function showReceipt() {
  requestAnimationFrame(() => {
    const receipt = document.getElementById("receipt");
    receipt?.focus({ preventScroll: true });
    // A new receipt is still inside the machine at this moment. The place where it will lie does not move.
    receipt?.parentElement?.scrollIntoView({ block: "start" });
  });
}
