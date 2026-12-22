import { readFileSync } from "node:fs";
import { vi } from "vitest";

/** For tests: "fetch" reads the files in public/ and there is no network. */
export function serveFilesFromDisk(): void {
  vi.stubGlobal("fetch", async (path: string) => new Response(readFileSync(`public/${path}`)));
}
