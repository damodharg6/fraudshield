import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "./", // relative links, so the pages also work in a sub-folder on GitHub Pages
  build: { rolldownOptions: { input: ["index.html", "desk.html"] } },
  server: { port: 5190, strictPort: true },
  test: { environment: "jsdom", setupFiles: "./src/test-setup.ts" },
});
