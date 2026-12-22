import { awayFrom, getSample, getSettings, toCards } from "./sample";
import type { Card, FraudSystem, Item, NewPayment, Show, Verdict } from "./system";

/** Talks to the real services. The web server passes /api on to them. */
export class ServerSystem implements FraudSystem {
  readonly isPractice = false;

  private constructor(
    readonly cutoffs: { reviewFrom: number; blockFrom: number },
    readonly cards: Card[],
  ) {}

  static async open(): Promise<ServerSystem> {
    const [settings, sample] = await Promise.all([getSettings(), getSample()]);
    return new ServerSystem({ reviewFrom: settings.review_from, blockFrom: settings.block_from }, toCards(sample));
  }

  list(show: Show): Promise<Item[]> {
    return ask(`/api/decisions?show=${show}&limit=100`);
  }

  find(paymentId: string): Promise<Item> {
    return ask(`/api/decisions/${encodeURIComponent(paymentId)}`);
  }

  before(paymentId: string): Promise<Item[]> {
    return ask(`/api/decisions/${encodeURIComponent(paymentId)}/before`);
  }

  async review(paymentId: string, verdict: Verdict, note: string): Promise<void> {
    await ask(`/api/decisions/${encodeURIComponent(paymentId)}/review`, { verdict, note, reviewer: "Review desk" });
  }

  async pay({ card, cents, category, hour, kmFromHome }: NewPayment): Promise<Item> {
    const place = awayFrom(card.home, kmFromHome);
    const paymentId = crypto.randomUUID();
    await ask("/api/payments", {
      paymentId,
      cardId: card.id,
      amountCents: cents,
      category,
      merchant: "Your test shop",
      merchantLat: place.lat,
      merchantLong: place.long,
      paidAt: lastTime(hour).toISOString(),
    });
    // "Accepted" comes at once. The decision follows a moment later.
    for (let attempt = 0; attempt < 100; attempt++) {
      const answer = await fetch(`/api/decisions/${paymentId}`);
      if (answer.ok) return answer.json() as Promise<Item>;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("The payment was accepted, but there is no decision after 5 seconds. Is the decision service up?");
  }
}

/** Now, or the last time today or yesterday when a clock in UTC showed this hour. */
function lastTime(hour: number): Date {
  const now = new Date();
  if (now.getUTCHours() === hour) return now;
  const then = new Date(now);
  then.setUTCHours(hour);
  if (then > now) then.setUTCDate(then.getUTCDate() - 1);
  return then;
}

async function ask<T>(path: string, body?: unknown): Promise<T> {
  const answer = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const content = (await answer.json().catch(() => null)) as { detail?: string } | null;
  if (!answer.ok) throw new Error(content?.detail ?? `The server answered ${answer.status}`);
  return content as T;
}
