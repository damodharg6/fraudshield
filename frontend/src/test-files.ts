import { readFileSync } from "node:fs";
import { vi } from "vitest";
import type { FraudSystem, Show } from "./desk/system";

const fromDisk = (path: string) => new Response(readFileSync(`public/${path}`));

/** For tests: "fetch" reads the files in public/ and there is no network. */
export function serveFilesFromDisk(): void {
  vi.stubGlobal("fetch", async (path: string) => fromDisk(path));
}

/** For tests: the addresses of the Java services, answered by the practice system. */
export function serveApi(system: FraudSystem): { areDown: boolean } {
  const services = { areDown: false };
  const ids = new Map<string, string>(); // the desk's payment, and the same one in the practice system
  vi.stubGlobal("fetch", async (path: string, request?: RequestInit) => {
    if (!path.startsWith("/api/")) return fromDisk(path);
    if (services.areDown) throw new Error("Failed to fetch");
    const [, id, part] = path.match(/^\/api\/decisions\/([^/?]+)\/?(\w*)$/) ?? [];
    const body = request?.body ? JSON.parse(String(request.body)) : null;
    if (path === "/api/payments") {
      const card = system.cards.find((other) => other.id === body.cardId)!;
      const hour = new Date(body.paidAt).getUTCHours();
      const kmFromHome = (body.merchantLat - card.home.lat) * 111.195;
      const item = await system.pay({ card, paise: body.amountPaise, category: body.category, hour, kmFromHome });
      ids.set(body.paymentId, item.decision.paymentId);
      return Response.json({ paymentId: body.paymentId }, { status: 202 });
    }
    if (!id) {
      // A few are enough: an answer in JSON needs the reasons of every payment in it, and the model works them out here.
      const show = new URL(path, "http://desk").searchParams.get("show") as Show;
      return Response.json((await system.list(show)).slice(0, 12));
    }
    const known = ids.get(id) ?? id;
    if (part === "before") return Response.json(await system.before(known));
    if (part === "review") {
      await system.review(known, body.verdict, body.note);
      return Response.json({}, { status: 201 });
    }
    const item = await system.find(known);
    return Response.json({ ...item, decision: { ...item.decision, reasons: item.decision.reasons, paymentId: id } });
  });
  return services;
}
