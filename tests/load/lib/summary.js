/**
 * handleSummary factory: writes <RESULTS_DIR>/<scenario>-<timestamp>.json (raw k6 summary) and .md (report table),
 * and prints a short verdict to stdout. Copy the .md into docs/LOAD_TEST_REPORT.md together with the environment spec.
 */
import { BASE_URL, DATA_MODE, RESULTS_DIR, RUN_ID, SUPABASE_URL } from "./config.js";

const fmtMs = (v) => (typeof v === "number" ? `${v.toFixed(0)} ms` : "—");
const fmtPct = (v) => (typeof v === "number" ? `${(v * 100).toFixed(2)} %` : "—");
const fmtNum = (v) => (typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : "—");
const host = (u) => (/^[a-z]+:\/\/([^/?#]+)/i.exec(u || "") || [])[1] || "—";

function trendRow(name, m) {
  if (!m) return null;
  const v = m.values;
  return `| ${name} | ${fmtNum(v.count)} | ${fmtMs(v.med)} | ${fmtMs(v["p(95)"])} | ${fmtMs(v["p(99)"])} | ${fmtMs(v.max)} |`;
}

function thresholdLines(metrics) {
  const out = [];
  for (const [name, m] of Object.entries(metrics)) {
    if (!m.thresholds) continue;
    for (const [expr, res] of Object.entries(m.thresholds)) {
      out.push(`| ${name} | \`${expr}\` | ${res.ok ? "✅ PASS" : "❌ FAIL"} |`);
    }
  }
  return out;
}

export function makeSummary(scenario) {
  return function handleSummary(data) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const base = `${RESULTS_DIR}/${scenario}-${stamp}`;
    const m = data.metrics;
    const val = (k, f) => (m[k] ? m[k].values[f] : undefined);
    const thr = thresholdLines(m);
    const failed = thr.filter((l) => l.includes("FAIL")).length;
    const durationS = (data.state && data.state.testRunDurationMs ? data.state.testRunDurationMs : 0) / 1000;

    const md = [
      `# k6 result — ${scenario}`,
      "",
      `- Run id: \`${RUN_ID}\` · finished: ${new Date().toISOString()} · duration: ${durationS.toFixed(0)} s`,
      `- Target: web \`${host(BASE_URL)}\` (DATA_MODE=${DATA_MODE}) · supabase \`${host(SUPABASE_URL)}\``,
      `- Max VUs: ${fmtNum(val("vus_max", "max") ?? val("vus_max", "value"))} · iterations: ${fmtNum(val("iterations", "count"))}`,
      `- Throughput: ${fmtNum(val("http_reqs", "rate"))} req/s (${fmtNum(val("http_reqs", "count"))} requests)`,
      `- HTTP 5xx rate: ${fmtPct(val("http_5xx", "rate"))} · request failure rate (k6 http_req_failed): ${fmtPct(val("http_req_failed", "rate"))} · checks passed: ${fmtPct(val("checks", "rate"))}`,
      "",
      "> Fill in the environment (server spec, region, DB plan, pooler mode, k6 machine) in docs/LOAD_TEST_REPORT.md — results are only meaningful with it.",
      "",
      "## Latency",
      "| Metric | Count | p50 | p95 | p99 | Max |",
      "|---|---|---|---|---|---|",
      ...["read_latency", "write_latency", "login_latency", "telemetry_latency", "http_req_duration"]
        .map((k) => trendRow(k, m[k]))
        .filter(Boolean),
      "",
      "## Events & auth counters",
      "| Counter | Value |",
      "|---|---|",
      ...[
        "events_sent",
        "events_resent",
        "events_accepted",
        "events_duplicates",
        "events_unacknowledged",
        "telemetry_rate_limited",
        "login_rate_limited",
        "auth_redirects",
      ]
        .filter((k) => m[k])
        .map((k) => `| ${k} | ${fmtNum(m[k].values.count)} |`),
      ...(m.login_system_errors ? [`| login_system_errors (rate) | ${fmtPct(m.login_system_errors.values.rate)} |`] : []),
      "",
      "## Thresholds",
      "| Metric | Threshold | Result |",
      "|---|---|---|",
      ...(thr.length ? thr : ["| — | — | — |"]),
      "",
      `**Verdict:** ${failed === 0 ? "all thresholds passed" : `${failed} threshold(s) FAILED`} — a single run on one environment is evidence, not proof; see docs/LOAD_TEST_PLAN.md §6.`,
      "",
    ].join("\n");

    return {
      [`${base}.json`]: JSON.stringify(data, null, 2),
      [`${base}.md`]: md,
      stdout: `\n${scenario}: ${failed === 0 ? "thresholds PASSED" : `${failed} threshold(s) FAILED`} · report: ${base}.md\n`,
    };
  };
}
