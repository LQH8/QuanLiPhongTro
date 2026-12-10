#!/usr/bin/env node
/**
 * SmartHost AI — web / HTTP attack suite (red team, phase 1).
 * Target: a LOCAL web build only (default http://localhost:3300, DATA_MODE=demo). Refuses any other host unless
 * SEC_ALLOW_TARGET=1 is set for an approved staging URL. Requests are few and sequential — no flooding.
 *
 *   PASS = blocked / secure · VULN = finding still open · INFO = observation · SKIP = precondition missing
 * Usage:  BASE_URL=http://localhost:3300 node tests/security/web-attacks.mjs     (exit 1 while any VULN remains)
 */
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BASE = (process.env.BASE_URL ?? "http://localhost:3300").replace(/\/$/, "");
const host = new URL(BASE).hostname;
if (!["localhost", "127.0.0.1"].includes(host) && process.env.SEC_ALLOW_TARGET !== "1") {
  console.error(`Refusing to attack ${BASE}: only localhost is in scope (docs/SECURITY_TEST_SCOPE.md).`);
  process.exit(2);
}

const results = [];
const out = (s) => process.stdout.write(`${s}\n`);
async function check(id, title, fn, { sec = null, kind = "attack" } = {}) {
  try {
    const r = await fn();
    const status = r.skip ? "SKIP" : kind === "info" ? "INFO" : r.blocked ? "PASS" : "VULN";
    results.push({ id, status, sec });
    out(`${status.padEnd(4)} ${id.padEnd(4)} ${title}${sec ? ` [${sec}]` : ""} — ${r.detail ?? ""}`);
  } catch (e) {
    results.push({ id, status: "ERROR", sec });
    out(`ERR  ${id.padEnd(4)} ${title} — ${e.message}`);
  }
}
const get = (p, opts = {}) => fetch(BASE + p, { redirect: "manual", ...opts });
const cookieFor = (role) => ({ cookie: `sh_demo_role=${role}` });

out(`SmartHost AI — web attack suite → ${BASE}\n`);
const ping = await get("/login").catch(() => null);
if (!ping || ping.status !== 200) {
  out("Target not reachable — start it with:  cd frontend/web; $env:DATA_MODE='demo'; $env:ALLOW_DEMO_IN_PRODUCTION='1'; npx next start -p 3300");
  process.exit(2);
}
const demo = (await (await get("/login")).text()).includes("Vào bản demo");

// ── security headers / misconfiguration ────────────────────────────────────
out("— Headers & misconfiguration");
const home = await get("/");
const h = (k) => home.headers.get(k);
await check("W01", "Content-Security-Policy header present", async () => ({ blocked: !!h("content-security-policy"), detail: h("content-security-policy") ?? "missing" }), { sec: "SEC-004" });
await check("W02", "clickjacking: X-Frame-Options / frame-ancestors", async () => ({ blocked: /deny|sameorigin/i.test(h("x-frame-options") ?? "") || /frame-ancestors/.test(h("content-security-policy") ?? ""), detail: `XFO=${h("x-frame-options")}` }));
await check("W03", "nosniff + referrer policy + no X-Powered-By", async () => ({
  blocked: h("x-content-type-options") === "nosniff" && !!h("referrer-policy") && !h("x-powered-by"),
  detail: `nosniff=${h("x-content-type-options")} referrer=${h("referrer-policy")} x-powered-by=${h("x-powered-by") ?? "absent"}`,
}));
await check("W04", "HSTS (only meaningful behind TLS — verify on the real domain)", async () => ({ detail: `strict-transport-security=${h("strict-transport-security") ?? "absent on http://localhost"}` }), { kind: "info" });
await check("W05", "unsupported method (TRACE) — generic error, no stack to client", async () => {
  // fetch() refuses TRACE, so use the raw http client
  const { status, body } = await new Promise((resolve, reject) => {
    const u = new URL(BASE + "/");
    const req = http.request({ host: u.hostname, port: u.port, path: "/", method: "TRACE" }, (res) => {
      let b = "";
      res.on("data", (d) => (b += d)).on("end", () => resolve({ status: res.statusCode, body: b }));
    });
    req.on("error", reject);
    req.end();
  });
  return { blocked: !/at\s+\S+\s+\(|node:internal|\.js:\d+/.test(body), detail: `status=${status} body="${body.slice(0, 40)}" (stack trace is written to the server log on every such request)` };
});

// ── authentication / session ───────────────────────────────────────────────
out("— Authentication & session");
await check("W06", "anonymous access to protected areas is redirected", async () => {
  const leaks = [];
  for (const p of ["/dashboard", "/dashboard/tenants", "/dashboard/invoices", "/portal", "/portal/invoices", "/admin", "/admin/audit-logs"]) {
    const r = await get(p);
    if (!(r.status >= 300 && r.status < 400 && /\/login/.test(r.headers.get("location") ?? ""))) leaks.push(`${p}:${r.status}`);
  }
  return { blocked: leaks.length === 0, detail: leaks.join(" ") || "7 routes → 307 /login" };
});
await check("W07", "forged / garbage demo cookie does not render a dashboard", async () => {
  const r = await get("/dashboard", { headers: cookieFor("OWNER%27%3Cscript%3E") });
  const body = await r.text();
  return { blocked: !/Xin chào/.test(body) && /NEXT_REDIRECT;replace;\/login/.test(body), detail: `status=${r.status}, in-stream redirect to /login` };
});
await check("W08", "production server refuses DATA_MODE=demo unless explicitly opted in", async () => {
  const envFile = pathToFileURL(path.join(root, "frontend/web/src/lib/env.ts")).href;
  const code = `const { parseServerEnv } = await import(${JSON.stringify(envFile)});
    let refused = false; try { parseServerEnv({ DATA_MODE: "demo", NODE_ENV: "production" }); } catch { refused = true; }
    const optedIn = parseServerEnv({ DATA_MODE: "demo", NODE_ENV: "production", ALLOW_DEMO_IN_PRODUCTION: "1" }).DATA_MODE;
    console.log(JSON.stringify({ refused, optedIn }));`;
  const r = spawnSync(process.execPath, ["--no-warnings", "--experimental-strip-types", "--input-type=module", "-e", code], { encoding: "utf8", cwd: path.join(root, "frontend/web") });
  if (r.status !== 0) return { skip: true, detail: `cannot evaluate env guard: ${r.stderr.slice(0, 160)}` };
  const v = JSON.parse(r.stdout.trim());
  return { blocked: v.refused, detail: `demo + NODE_ENV=production → ${v.refused ? "refused at startup" : "ACCEPTED"}; explicit ALLOW_DEMO_IN_PRODUCTION=1 → ${v.optedIn} (this local target runs with that opt-in)` };
}, { sec: "SEC-011" });
await check("W09", "open redirect after login via ?next= (safeNext bypass)", async () => {
  const helper = path.join(root, "frontend/web/src/lib/safe-redirect.ts");
  const form = readFileSync(path.join(root, "frontend/web/src/components/forms/auth-forms.tsx"), "utf8");
  if (!/safeRedirectPath\(/.test(form)) return { blocked: false, detail: "login form does not use safeRedirectPath" };
  const payloads = ["/\\evil.example", "/\t/evil.example", "/\n/evil.example", "//evil.example", "///evil.example", "https://evil.example", "javascript:alert(1)", "/%5Cevil.example", "/dashboard/%2F%2Fevil.example"];
  const code = `const m = await import(${JSON.stringify(pathToFileURL(helper).href)});
    const base = ${JSON.stringify(BASE)};
    const ps = ${JSON.stringify(payloads)};
    console.log(JSON.stringify(ps.map((p) => { const a = m.safeRedirectPath(p, base); return a && new URL(a, base).host !== new URL(base).host ? p : null; }).filter(Boolean)));`;
  const r = spawnSync(process.execPath, ["--no-warnings", "--experimental-strip-types", "--input-type=module", "-e", code], { encoding: "utf8" });
  if (r.status !== 0) return { skip: true, detail: `cannot evaluate helper: ${r.stderr.slice(0, 120)}` };
  const escaped = JSON.parse(r.stdout.trim());
  return { blocked: escaped.length === 0, detail: escaped.length ? `resolves off-site: ${escaped.join(", ")}` : `${payloads.length} payloads rejected (same-origin + area allow-list)` };
}, { sec: "SEC-003" });
await check("W10", "demo session cookie flags", async () => {
  const html = await (await get("/login")).text();
  const aid = /name="\$ACTION_ID_([a-f0-9]+)"/.exec(html)?.[1];
  if (!aid) return { skip: true, detail: "no demo form" };
  const fd = new FormData();
  fd.set(`$ACTION_ID_${aid}`, "");
  fd.set("role", "TENANT");
  const r = await get("/login", { method: "POST", body: fd, headers: { origin: BASE } });
  const c = r.headers.get("set-cookie") ?? "";
  return { blocked: /HttpOnly/i.test(c) && /SameSite=lax|SameSite=strict/i.test(c), detail: c.replace(/sh_demo_role=[^;]*/, "sh_demo_role=<v>").slice(0, 110) };
});

// ── CSRF / API ─────────────────────────────────────────────────────────────
out("— CSRF & API");
await check("W11", "server action from a foreign Origin is rejected (CSRF)", async () => {
  const html = await (await get("/login")).text();
  const aid = /name="\$ACTION_ID_([a-f0-9]+)"/.exec(html)?.[1];
  if (!aid) return { skip: true, detail: "no server-action form on /login" };
  const fd = new FormData();
  fd.set(`$ACTION_ID_${aid}`, "");
  fd.set("role", "SUPER_ADMIN");
  const r = await get("/login", { method: "POST", body: fd, headers: { origin: "http://evil.example" } });
  return { blocked: !r.headers.get("set-cookie"), detail: `status=${r.status}, cookie set=${!!r.headers.get("set-cookie")}` };
});
await check("W12", "SePay webhook without / with wrong API key", async () => {
  const codes = [];
  for (const auth of [undefined, "Apikey wrong-key-000000000", "Bearer x", "apikey "]) {
    const r = await get("/api/webhooks/sepay", { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) }, body: "{}" });
    codes.push(r.status);
  }
  return { blocked: codes.every((c) => c === 401 || c === 503), detail: `statuses=${codes.join(",")} (503 = not configured locally; 401 path BLOCKED until a key is set)` };
});
await check("W13", "cron endpoint without secret", async () => {
  const r = await get("/api/cron/mark-overdue");
  return { blocked: r.status === 401 || r.status === 503, detail: `status=${r.status}` };
});
await check("W14", "reflected XSS via search / filter / token params", async () => {
  const payload = "<script>alert(1)</script>";
  const hits = [];
  for (const [p, role] of [
    [`/dashboard/invoices?q=${encodeURIComponent(payload)}`, "OWNER"],
    [`/dashboard/rooms?q=${encodeURIComponent(payload)}&status=${encodeURIComponent('"><img src=x onerror=alert(1)>')}`, "OWNER"],
    [`/r/${encodeURIComponent(payload)}`, null],
    [`/login?next=${encodeURIComponent("javascript:alert(1)")}`, null],
  ]) {
    const r = await get(p, role && demo ? { headers: cookieFor(role) } : {});
    const body = await r.text();
    if (body.includes(payload) || body.includes("<img src=x onerror")) hits.push(p);
  }
  return { blocked: hits.length === 0, detail: hits.length ? `unescaped in: ${hits.join(" ")}` : "payloads escaped / not reflected (React + RSC escaping)" };
});
await check("W15", "verbose errors: malformed ids do not leak stack/SQL", async () => {
  if (!demo) return { skip: true, detail: "needs demo cookie" };
  const r = await get("/dashboard/invoices/'%20or%201=1--", { headers: cookieFor("OWNER") });
  const body = await r.text();
  return { blocked: !/stack|at Object\.|PostgrestError|syntax error at or near/i.test(body), detail: `status=${r.status}, no stack/SQL text in body` };
});
await check("W16", "rate limiting on public endpoints (/api/telemetry → 429 + Retry-After)", async () => {
  const ev = () => ({ events: [{ event_id: crypto.randomUUID(), type: "qa.probe", ts: new Date().toISOString() }] });
  let limited = null;
  for (let i = 0; i < 140 && !limited; i++) {
    const r = await get("/api/telemetry", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ev()) });
    if (r.status === 429) limited = { i, retry: r.headers.get("retry-after") };
  }
  return { blocked: !!limited && Number(limited.retry) > 0, detail: limited ? `429 after ${limited.i + 1} requests, Retry-After=${limited.retry}s (login/signup/reset limits: unit-tested, password path BLOCKED without Supabase)` : "no 429 in 140 requests" };
}, { sec: "SEC-012" });

// ── client bundle ──────────────────────────────────────────────────────────
out("— Client bundle");
await check("W17", "no source maps / server secrets in client JS", async () => {
  const html = await (await get("/")).text();
  const chunks = [...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]).slice(0, 15);
  let maps = 0;
  let secrets = 0;
  for (const c of chunks) {
    const r = await get(`${c}.map`);
    if (r.status === 200) maps++;
    const js = await (await get(c)).text();
    if (/SUPABASE_SECRET_KEY|sb_secret_|ID_NUMBER_HMAC_KEY|SEPAY_WEBHOOK_API_KEY|CRON_SECRET|service_role/.test(js)) secrets++;
  }
  return { blocked: maps === 0 && secrets === 0, detail: `${chunks.length} chunks: maps=${maps} secret strings=${secrets}` };
});

// ── mobile (static, same parser the app uses) ──────────────────────────────
out("— Mobile app (static)");
await check("W18", "QR scanner treats look-alike hosts with /r/<token> as unknown (phishing) — runs the real classifier", async () => {
  const src = readFileSync(path.join(root, "frontend/mobile/src/lib/qr.ts"), "utf8");
  if (!src.includes('import { env } from "./env";')) return { skip: true, detail: "qr.ts imports changed — review manually" };
  // execute the real classifier with a fixed app origin (Node cannot resolve the app's extensionless imports)
  const tmp = path.join(root, "tests/security/.qr-under-test.ts");
  writeFileSync(tmp, src.replace('import { env } from "./env";', 'const env = { webUrl: "https://app.smarthost.example" };'));
  try {
    const cases = {
      "https://evil.example/r/AAAAAAAAAAAAAAAAAAAA": "unknown",
      "https://app.smarthost.example.evil.example/r/AAAAAAAAAAAAAAAAAAAA": "unknown",
      "http://app.smarthost.example/r/AAAAAAAAAAAAAAAAAAAA": "unknown",
      "https://app.smarthost.example/r/AAAAAAAAAAAAAAAAAAAA": "room",
      "smarthost://r/AAAAAAAAAAAAAAAAAAAA": "room",
    };
    const code = `const m = await import(${JSON.stringify(pathToFileURL(tmp).href)});
      const cases = ${JSON.stringify(cases)};
      console.log(JSON.stringify(Object.entries(cases).map(([d, want]) => { const r = m.classifyQr(d); return { d, want, got: r.kind, url: r.url ?? null }; })));`;
    const r = spawnSync(process.execPath, ["--no-warnings", "--experimental-strip-types", "--input-type=module", "-e", code], { encoding: "utf8" });
    if (r.status !== 0) return { skip: true, detail: r.stderr.slice(0, 160) };
    const rows = JSON.parse(r.stdout.trim());
    const wrong = rows.filter((x) => x.want !== x.got || (x.got === "room" && !String(x.url).startsWith("https://app.smarthost.example/r/")));
    return { blocked: wrong.length === 0, detail: wrong.length ? `misclassified: ${wrong.map((w) => `${w.d}→${w.got}`).join(", ")}` : `${rows.length} cases correct; room links always rebuilt on our own origin` };
  } finally {
    rmSync(tmp, { force: true });
  }
}, { sec: "SEC-013" });

// ── R. Second-round retest (new routes, variants) ──────────────────────────────────
out("— R. Second-round retest");
const post = (p, body, headers = {}) => get(p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });
const evt = (n = 1) => ({ events: Array.from({ length: n }, () => ({ event_id: crypto.randomUUID(), type: "qa.probe", ts: new Date().toISOString() })) });
await check("W19", "unsupported methods PUT / DELETE / PATCH → 405 from the proxy, no stack trace", async () => {
  const codes = [];
  for (const method of ["PUT", "DELETE", "PATCH"]) {
    const res = await new Promise((resolve, reject) => {
      const u = new URL(BASE + "/dashboard");
      const req = http.request({ host: u.hostname, port: u.port, path: u.pathname, method }, (r) => {
        let b = "";
        r.on("data", (d) => (b += d)).on("end", () => resolve({ status: r.statusCode, body: b }));
      });
      req.on("error", reject);
      req.end();
    });
    codes.push(`${method}:${res.status}${/at\s+\S+\s+\(|node:internal/.test(res.body) ? "+stack" : ""}`);
  }
  return { blocked: codes.every((c) => /:405$/.test(c)), detail: codes.join(" ") };
}, { sec: "SEC-018" });
await check("W19b", "TRACE is rejected by Next's request adapter BEFORE the proxy runs (500, generic body)", async () => {
  const res = await new Promise((resolve, reject) => {
    const u = new URL(BASE + "/");
    const req = http.request({ host: u.hostname, port: u.port, path: "/", method: "TRACE" }, (r) => {
      let b = "";
      r.on("data", (d) => (b += d)).on("end", () => resolve({ status: r.statusCode, body: b }));
    });
    req.on("error", reject);
    req.end();
  });
  return { detail: `status=${res.status} body="${res.body.slice(0, 30)}" — not reachable by app code; ACCEPTED_RISK, deny TRACE at the CDN / reverse proxy (SEC-018)` };
}, { kind: "info", sec: "SEC-018" });
await check("W20", "/api/telemetry rejects oversized body, bad JSON, >50 events, bad event types", async () => {
  const big = await post("/api/telemetry", JSON.stringify({ events: [{ event_id: crypto.randomUUID(), type: "x", ts: new Date().toISOString(), props: { pad: "a".repeat(40000) } }] }));
  const bad = await post("/api/telemetry", "{not json");
  const many = await post("/api/telemetry", JSON.stringify(evt(51)));
  const typ = await post("/api/telemetry", JSON.stringify({ events: [{ event_id: crypto.randomUUID(), type: "<script>", ts: new Date().toISOString() }] }));
  const s4 = [big.status, bad.status, many.status, typ.status];
  return { blocked: s4[0] === 413 && s4.slice(1).every((c) => c === 400 || c === 429), detail: `413? ${s4[0]} · bad JSON ${s4[1]} · 51 events ${s4[2]} · bad type ${s4[3]}` };
});
await check("W21", "/api/telemetry error bodies leak no stack / internals", async () => {
  const r = await post("/api/telemetry", '{"events":[{"event_id":"not-a-uuid"}]}');
  const b = await r.text();
  return { blocked: !/at\s+\S+\s+\(|ZodError|node_modules|supabase\.co/i.test(b), detail: `status=${r.status} body=${b.slice(0, 80)}` };
});
await check("W22", "rotating a spoofed X-Forwarded-For first hop does not escape the per-IP limit (proxy appends the real hop)", async () => {
  // a reverse proxy APPENDS the real client address; the attacker controls only the entries before it
  let at = null;
  for (let i = 0; i < 140 && at === null; i++) {
    const r = await post("/api/telemetry", JSON.stringify(evt()), { "x-forwarded-for": `203.0.113.${i % 250}, 127.0.0.1` });
    if (r.status === 429) at = i + 1;
  }
  return { blocked: at !== null, detail: at ? `still limited after ${at} requests despite ${Math.min(at, 140)} different first hops` : "never limited — first hop is trusted" };
}, { sec: "SEC-014" });
await check("W23", "bare self-host without a proxy: client-chosen X-Forwarded-For (single value) picks the bucket", async () => {
  const r = await post("/api/telemetry", JSON.stringify(evt()), { "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 250)}` });
  return { detail: `status=${r.status} — expected 202 here: without a trusted proxy the IP is client-controlled; deploy behind Vercel / set TRUSTED_IP_HEADER (residual risk, see register SEC-014)` };
}, { kind: "info" });
await check("W24", "/api/health: liveness reveals no versions/hosts; deep check without credentials", async () => {
  const a = await get("/api/health");
  const ja = await a.json().catch(() => ({}));
  const d = await get("/api/health?deep=1");
  const jd = await d.json().catch(() => ({}));
  return { detail: `status=${a.status} keys=${Object.keys(ja).join(",")} · deep status=${d.status} db=${jd.db} — 'mode' still exposed, deep probe unauthenticated (SEC-021 OPEN, outside SEC-FIX scope)` };
}, { kind: "info", sec: "SEC-021" });
await check("W25", "CSP blocks framing, plugins and foreign script/connect origins", async () => {
  const c = (await get("/login")).headers.get("content-security-policy") ?? "";
  const need = ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "default-src 'self'"];
  const missing = need.filter((n) => !c.includes(n));
  const wildcard = /script-src[^;]*(\*|https:)/.test(c) || /connect-src[^;]*\*/.test(c);
  return { blocked: missing.length === 0 && !wildcard, detail: missing.length ? `missing: ${missing.join(", ")}` : `ok (script-src uses 'unsafe-inline' — PPR trade-off, documented)` };
}, { sec: "SEC-004" });
await check("W26", "client-supplied X-Request-Id is not echoed as the server trace id", async () => {
  const r = await get("/login", { headers: { "x-request-id": "forged-trace-0001" } });
  const rid = r.headers.get("x-request-id");
  return { blocked: rid !== "forged-trace-0001" && /^[0-9a-f-]{36}$/.test(rid ?? ""), detail: `response x-request-id=${rid}` };
}, { sec: "SEC-015" });
await check("W27", "demo session cannot reach another role's area by switching cookie value mid-session", async () => {
  if (!demo) return { skip: true, detail: "target not in demo mode" };
  const r = await get("/admin/audit-logs", { headers: cookieFor("TENANT") });
  const loc = r.headers.get("location") ?? "";
  const body = r.status === 200 ? await r.text() : "";
  return { blocked: !/Nhật ký hệ thống/.test(body) || /NEXT_REDIRECT/.test(body), detail: `status=${r.status} ${loc}` };
});

const by = (s) => results.filter((r) => r.status === s).length;
out(`\nResult: ${by("PASS")} blocked · ${by("VULN")} vulnerable · ${by("INFO")} info · ${by("SKIP")} skipped · ${by("ERROR")} errors`);
const open = [...new Set(results.filter((r) => r.status === "VULN").map((r) => r.sec).filter(Boolean))];
if (open.length) out(`Open findings: ${open.join(", ")}`);
process.exit(by("VULN") + by("ERROR") > 0 ? 1 : 0);
