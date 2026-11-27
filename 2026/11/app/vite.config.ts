/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import UnoCSS from "unocss/vite";

export default defineConfig({
  plugins: [UnoCSS(), solid()],
  server: { port: 5173 },
  // DuckDB-WASM needs cross-origin isolation for its threaded build; this month aggregates in
  // memory (496 KiB of JSON against a 32 MB engine), so the client is excluded from the graph.
  optimizeDeps: { exclude: ["@duckdb/duckdb-wasm"] },
  // Pure data-layer tests: no DOM needed. Without this, vite-plugin-solid makes vitest pick
  // jsdom and the run dies on a missing package (2026/10 recorded exactly this).
  test: { environment: "node" },
});
