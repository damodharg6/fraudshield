import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(cleanup);

// Parts of a browser that jsdom does not have. They only matter for how the page looks.
class Watcher {
  observe() {}
  disconnect() {}
}
vi.stubGlobal("IntersectionObserver", Watcher);
vi.stubGlobal("ResizeObserver", Watcher);
vi.stubGlobal("matchMedia", () => ({ matches: true })); // no motion
vi.stubGlobal("scrollTo", () => {});
Element.prototype.scrollIntoView = () => {};
