/**
 * Guards against brand drift: brand.css must mirror packages/config design tokens exactly
 * (docs/BRAND_GUIDELINE.md). If this fails, change design-tokens.ts first, then brand.css.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { brand, palette, semanticColors, surfaces } from "@smarthost/config";

// vitest root = frontend/web (jsdom env: import.meta.url is not a file: URL)
const css = readFileSync(join(process.cwd(), "src/app/brand.css"), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const end = css.indexOf("}", start);
  const vars: Record<string, string> = {};
  for (const m of css.slice(start, end).matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    vars[m[1] as string] = (m[2] as string).trim().toLowerCase();
  }
  return vars;
}

const light = block(":root");
const dark = block(".dark");

const MAP = {
  background: "background",
  surface: "surface",
  "surface-muted": "surfaceMuted",
  border: "border",
  foreground: "text",
  "muted-foreground": "textMuted",
  "muted-foreground-subtle": "textMutedSubtle",
  primary: "primary",
  "primary-foreground": "primaryForeground",
  secondary: "secondary",
  accent: "accent",
  ring: "focusRing",
  success: "success",
  "success-soft": "successSoft",
  "success-strong": "successStrong",
  warning: "warning",
  "warning-soft": "warningSoft",
  "warning-strong": "warningStrong",
  danger: "danger",
  "danger-soft": "dangerSoft",
  "danger-strong": "dangerStrong",
  info: "info",
  "info-soft": "infoSoft",
  "info-strong": "infoStrong",
  brand: "brand",
  "brand-soft": "brandSoft",
  "brand-strong": "brandStrong",
  "brand-foreground": "brandForeground",
  "brand-bright": "brandBright",
  window: "window",
  coral: "coral",
  "coral-soft": "coralSoft",
  "coral-strong": "coralStrong",
} as const;

describe("brand.css mirrors design tokens", () => {
  it.each(Object.entries(MAP))("light --%s", (cssVar, token) => {
    expect(light[cssVar]).toBe(semanticColors.light[token].toLowerCase());
  });
  it.each(Object.entries(MAP).filter(([v]) => v !== "primary-foreground" && v !== "accent"))(
    "dark --%s",
    (cssVar, token) => {
      expect(dark[cssVar]).toBe(semanticColors.dark[token].toLowerCase());
    },
  );
  it("uses the official brand colors", () => {
    expect(light.primary).toBe(brand.ink.toLowerCase());
    expect(light.secondary).toBe(brand.tealDeep.toLowerCase());
    expect(light.brand).toBe(brand.teal.toLowerCase());
    expect(light.sidebar).toBe(brand.ink.toLowerCase());
    expect(light["sidebar-pill"]).toBe(brand.mint.toLowerCase());
    expect(light["chart-1"]).toBe(palette.teal[600].toLowerCase());
    expect(light["hero-from"]).toBe(brand.teal.toLowerCase());
  });
  it.each(["light", "dark"] as const)("%s canvas & surface layers mirror `surfaces`", (mode) => {
    const vars = mode === "light" ? light : dark;
    for (const [token, value] of Object.entries(surfaces[mode])) {
      const cssVar = token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      expect(vars[cssVar], `--${cssVar}`).toBe(value.toLowerCase());
    }
  });
});
