import type { Outcome } from "../desk/system";
import slips from "./slips.json";

export type Choice = "LET" | "STOP";

/** One real payment of the sample, what the model decided, and what was true. */
export interface Slip {
  paymentId: string;
  paidAt: string;
  amountPaise: number;
  category: string;
  homeKm: number;
  usualPaise: number;
  usualHerePaise: number;
  outcome: Outcome;
  chance: number;
  wasFraud: boolean;
  why: string;
}

export const GAME = slips.game as Slip[];
export const DOUBTFUL = slips.doubtful as Slip;

export interface Count {
  right: number;
  wrong: number;
  /** Only the model can do this. It is neither right nor wrong. */
  asked: number;
  stolenLetThroughPaise: number;
  honestStopped: number;
}

/** Right or wrong, or null when a person was asked. */
export function isRight(answer: Choice | null, slip: Slip): boolean | null {
  return answer === null ? null : (answer === "STOP") === slip.wasFraud;
}

export const ofModel = ({ outcome }: Slip): Choice | null =>
  outcome === "REVIEW" ? null : outcome === "BLOCK" ? "STOP" : "LET";

/** The same rules for the visitor and for the model. */
export function count(answers: (Choice | null)[], payments: Slip[]): Count {
  const result: Count = { right: 0, wrong: 0, asked: 0, stolenLetThroughPaise: 0, honestStopped: 0 };
  payments.forEach((slip, index) => {
    const answer = answers[index]!;
    const right = isRight(answer, slip);
    if (right === null) result.asked++;
    else if (right) result.right++;
    else result.wrong++;
    if (answer === "LET" && slip.wasFraud) result.stolenLetThroughPaise += slip.amountPaise;
    if (answer === "STOP" && !slip.wasFraud) result.honestStopped++;
  });
  return result;
}
