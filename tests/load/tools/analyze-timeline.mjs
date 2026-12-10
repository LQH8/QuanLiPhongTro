#!/usr/bin/env node
/**
 * Turns a k6 CSV export (`k6 run --out csv=file.csv …`) into a per-time-bucket table so you can see WHERE
 * latency and errors start to break during stress/soak runs (the end-of-test summary only shows aggregates).
 * Usage: node tests/load/tools/analyze-timeline.mjs <file.csv> [bucketSeconds=30]
 */
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

const [file, bucketArg] = process.argv.slice(2);
if (!file) {
  console.error("Usage: node tests/load/tools/analyze-timeline.mjs <file.csv> [bucketSeconds]");
  process.exit(2);
}
const bucketS = Number(bucketArg) || 30;
const buckets = new Map();
let idx = null;
let t0 = null;

const pct = (arr, p) => {
  if (!arr.length) return NaN;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};

const rl = createInterface({ input: createReadStream(file) });
for await (const line of rl) {
  const cols = line.split(",");
  if (!idx) {
    idx = Object.fromEntries(cols.map((c, i) => [c.trim(), i]));
    for (const need of ["metric_name", "timestamp", "metric_value"]) {
      if (!(need in idx)) throw new Error(`CSV header missing "${need}" — is this a k6 --out csv file?`);
    }
    continue;
  }
  const name = cols[idx.metric_name];
  const ts = Number(cols[idx.timestamp]);
  const value = Number(cols[idx.metric_value]);
  if (!Number.isFinite(ts)) continue;
  t0 ??= ts;
  const key = Math.floor((ts - t0) / bucketS);
  const b = buckets.get(key) ?? { read: [], write: [], reqs: 0, e5xx: 0, n5xx: 0, vus: 0 };
  if (name === "read_latency") b.read.push(value);
  else if (name === "write_latency") b.write.push(value);
  else if (name === "http_reqs") b.reqs += value;
  else if (name === "http_5xx") {
    b.n5xx += 1;
    b.e5xx += value;
  } else if (name === "vus") b.vus = Math.max(b.vus, value);
  buckets.set(key, b);
}

const f = (v) => (Number.isFinite(v) ? v.toFixed(0) : "—");
console.log(`| t (s) | VUs | req/s | read p95 | read p99 | write p95 | 5xx % |`);
console.log(`|---|---|---|---|---|---|---|`);
for (const [k, b] of [...buckets.entries()].sort((a, c) => a[0] - c[0])) {
  const e = b.n5xx ? ((b.e5xx / b.n5xx) * 100).toFixed(2) : "—";
  console.log(`| ${k * bucketS} | ${b.vus} | ${(b.reqs / bucketS).toFixed(1)} | ${f(pct(b.read, 95))} | ${f(pct(b.read, 99))} | ${f(pct(b.write, 95))} | ${e} |`);
}
