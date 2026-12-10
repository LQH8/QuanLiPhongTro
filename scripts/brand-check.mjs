#!/usr/bin/env node
/**
 * Brand consistency check (docs/BRAND_GUIDELINE.md §9).
 * Fails when source files hard-code colors outside the token files:
 *  - hex / rgb() / hsl() color literals
 *  - raw Tailwind palette classes (bg-blue-500, text-emerald-600, ...)
 *  - decorative gradients
 * Allowed token files: packages/config/**, frontend/web/src/app/globals.css, frontend/web/src/app/brand.css,
 * frontend/web/src/styles/**, frontend/mobile/src/theme/**.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const SCAN = ["frontend/web/src", "frontend/mobile/src"];
const EXT = /\.(tsx?|jsx?|css|mjs)$/;
const ALLOW = [
  /^packages\/config\//,
  /^frontend\/web\/src\/app\/(globals|brand)\.css$/,
  /^frontend\/web\/src\/styles\//,
  /^frontend\/mobile\/src\/theme\//,
];
const SKIP_DIR = new Set(["node_modules", ".next", ".expo", "dist", "coverage"]);

const RULES = [
  { id: "hex-color", re: /(?<![\w&/-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g },
  { id: "rgb-hsl", re: /\b(?:rgba?|hsla?)\(\s*\d/g },
  {
    id: "raw-tailwind-color",
    re: /\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|decoration|divide|placeholder|shadow|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g,
  },
  { id: "gradient", re: /\b(?:bg-gradient-to-|linear-gradient\(|radial-gradient\(|LinearGradient\b)/g },
];

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (SKIP_DIR.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (EXT.test(name)) out.push(p);
  }
  return out;
}

const violations = [];
for (const base of SCAN) {
  for (const file of walk(join(ROOT, base))) {
    const rel = relative(ROOT, file).split(sep).join("/");
    if (ALLOW.some((a) => a.test(rel)) || /\.test\.|\.spec\./.test(rel)) continue;
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, i) => {
      if (/brand-check-ignore/.test(line)) return;
      for (const rule of RULES) {
        rule.re.lastIndex = 0;
        const m = rule.re.exec(line);
        if (m) violations.push(`${rel}:${i + 1}  [${rule.id}]  ${m[0]}`);
      }
    });
  }
}

if (violations.length) {
  console.error(`Brand check FAILED — ${violations.length} hard-coded color(s):\n` + violations.join("\n"));
  console.error("\nUse tokens from packages/config/src/design-tokens.ts (see docs/BRAND_GUIDELINE.md).");
  process.exit(1);
}
console.log("Brand check passed — no hard-coded colors outside token files.");
