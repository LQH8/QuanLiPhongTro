#!/usr/bin/env node
/**
 * Fails when a tracked source file has a UTF-8 BOM or double-encoded UTF-8 ("Há» tÃªn" instead of "Họ tên").
 * Typical cause on Windows: a file written back through a tool that read it as Windows-1252. Vietnamese UI strings
 * then reach users garbled, and no type check notices.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const EXT = /\.(ts|tsx|js|mjs|cjs|sql|json|css|md)$/;
const MOJIBAKE = /Ã[\u0080-\u00ff]|á»|áº|Ä‘|Æ°|â€[\u0080-\u00ff"]/;
const SELF = "scripts/encoding-check.mjs";

const files = execFileSync("git", ["ls-files", "-c", "-o", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => EXT.test(f) && f !== SELF && !f.includes("node_modules/") && !f.endsWith("package-lock.json"));

const bad = [];
for (const f of files) {
  let buf;
  try {
    buf = readFileSync(f);
  } catch {
    continue; // deleted in the working tree
  }
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) bad.push(`${f}: UTF-8 BOM`);
  const lines = buf.toString("utf8").split("\n");
  const i = lines.findIndex((l) => MOJIBAKE.test(l));
  if (i >= 0) bad.push(`${f}:${i + 1}: double-encoded UTF-8 → ${lines[i].trim().slice(0, 80)}`);
}

if (bad.length) {
  console.error(`Encoding check failed (${bad.length}):\n  ${bad.join("\n  ")}`);
  process.exit(1);
}
console.log(`Encoding check passed — ${files.length} files, no BOM or mojibake.`);
