#!/usr/bin/env node
/**
 * Runs a scenario with the k6 binary from K6_BIN, %LOCALAPPDATA%\Programs\k6\k6.exe, or `k6` on PATH.
 * Usage: node tests/load/tools/run-k6.mjs 01-smoke [extra k6 args…]
 * Example: node tests/load/tools/run-k6.mjs 03-target -e BASE_URL=http://localhost:3000 -e HOLD=15m
 */
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const [scenario, ...rest] = process.argv.slice(2);
if (!scenario) {
  console.error("Usage: node tests/load/tools/run-k6.mjs <01-smoke|02-normal|03-target|04-login-burst|05-log-ingestion|06-stress|07-soak> [k6 args]");
  process.exit(2);
}
const file = join("tests", "load", "scenarios", scenario.endsWith(".js") ? scenario : `${scenario}.js`);
if (!existsSync(file)) {
  console.error(`Scenario not found: ${file}`);
  process.exit(2);
}
const local = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "Programs", "k6", "k6.exe") : "";
const k6 = process.env.K6_BIN || (local && existsSync(local) ? local : "k6");
mkdirSync(join("tests", "load", "results"), { recursive: true });
const r = spawnSync(k6, ["run", ...rest, file], { stdio: "inherit" });
if (r.error) {
  console.error(`Could not start k6 (${k6}): ${r.error.message}. Install k6 or set K6_BIN.`);
  process.exit(1);
}
process.exit(r.status ?? 1);
