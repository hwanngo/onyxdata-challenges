import { defineConfig, presetUno } from "unocss";

/**
 * THIS MONTH'S IDENTITY LIVES IN src/theme.css; this file only exposes those tokens to
 * utility classes. Values come from design/direction.md, where every contrast ratio is
 * tools/audit_contrast.py output rather than an estimate.
 */
export default defineConfig({
  presets: [presetUno()],
  theme: {
    colors: {
      bg: "var(--bg)",
      raised: "var(--bg-raised)",
      sunken: "var(--bg-sunken)",
      ink: "var(--ink)",
      muted: "var(--ink-muted)",
      field: "var(--field)",
      returned: "var(--returned)",
      adrift: "var(--adrift)",
      band: "var(--band)",
    },
    fontFamily: {
      display: "var(--font-display)",
      body: "var(--font-body)",
      num: "var(--font-num)",
    },
  },
  shortcuts: {
    "sr-only":
      "absolute w-px h-px p-0 -m-px overflow-hidden whitespace-nowrap border-0 [clip:rect(0,0,0,0)]",
  },
});
