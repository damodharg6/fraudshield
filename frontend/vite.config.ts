import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "./", // relative links, so the pages also work in a sub-folder on GitHub Pages
  build: {
    rolldownOptions: { input: ["index.html", "desk.html"] },
    assetsInlineLimit: 0, // the security policy of the site refuses fonts that are written into the CSS
  },
  server: { port: 5190, strictPort: true },
  // The model runs inside the tests, which takes a while on a busy computer.
  test: { environment: "jsdom", setupFiles: "./src/test-setup.ts", testTimeout: 60_000 },
});
