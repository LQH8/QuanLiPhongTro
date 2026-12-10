/**
 * Shared configuration for every SmartHost k6 scenario.
 * All knobs come from environment variables (k6 `-e KEY=value` or the process env).
 */
import exec from "k6/execution";

export const env = (key, fallback) => {
  const v = __ENV[key];
  return v === undefined || v === "" ? fallback : v;
};
export const envInt = (key, fallback) => {
  const n = parseInt(env(key, ""), 10);
  return Number.isFinite(n) ? n : fallback;
};
export const envFloat = (key, fallback) => {
  const n = parseFloat(env(key, ""));
  return Number.isFinite(n) ? n : fallback;
};
export const envBool = (key, fallback = false) => {
  const v = env(key, "");
  if (v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(v).toLowerCase());
};

export const BASE_URL = env("BASE_URL", "http://localhost:3000").replace(/\/+$/, "");
export const SUPABASE_URL = env("SUPABASE_URL", "").replace(/\/+$/, "");
export const SUPABASE_KEY = env("SUPABASE_PUBLISHABLE_KEY", "");
/** demo → auth with the sh_demo_role cookie; supabase → cookies from tools/make-session-cookies.mjs */
export const DATA_MODE = env("DATA_MODE", "demo");
export const SKIP_TELEMETRY = envBool("SKIP_TELEMETRY", false);
export const RESULTS_DIR = env("RESULTS_DIR", "tests/load/results").replace(/\/+$/, "");
export const RUN_ID = env("RUN_ID", `run-${Date.now()}`);

/** Think time between user actions (seconds). Defaults follow a realistic 3–8 s range. */
export const THINK_MIN = envFloat("THINK_MIN", 3);
export const THINK_MAX = envFloat("THINK_MAX", 8);

function hostOf(url) {
  const m = /^[a-z]+:\/\/([^/:?#]+)/i.exec(url);
  return m ? m[1].toLowerCase() : "";
}

/**
 * Safety guard: refuse to load-test anything that is not an allowed (non-production) target.
 * Runs in the init context, so a thrown error aborts the test before any request is sent.
 */
export function assertSafeTargets(urls) {
  if (envBool("I_UNDERSTAND_NOT_PRODUCTION", false)) return;
  const allowed = env("ALLOWED_TARGETS", "localhost,127.0.0.1,staging")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const url of urls.filter(Boolean)) {
    const host = hostOf(url);
    if (!allowed.some((a) => host === a || host.includes(a))) {
      throw new Error(
        `Refusing to load-test "${host}": not in ALLOWED_TARGETS (${allowed.join(", ")}). ` +
          "Add the staging host to ALLOWED_TARGETS, or set I_UNDERSTAND_NOT_PRODUCTION=1 if you have written approval.",
      );
    }
  }
}

/** Percentiles reported everywhere (p50 = med). */
export const SUMMARY_TREND_STATS = ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max", "count"];

/** Acceptance thresholds from the requirement (docs/LOAD_TEST_PLAN.md §5). */
export function thresholds({ read = true, write = false, login = false, telemetry = false } = {}) {
  const t = {
    http_5xx: ["rate<0.01"],
    checks: ["rate>0.99"],
  };
  if (read) t.read_latency = ["p(95)<800", "p(99)<1500"];
  if (write) t.write_latency = ["p(95)<1000", "p(99)<2000"];
  if (login) {
    t.login_latency = ["p(95)<2000"];
    t.login_system_errors = ["rate<0.01"];
  }
  if (telemetry) {
    t.telemetry_latency = ["p(95)<1000", "p(99)<2000"];
    t.events_unacknowledged = ["count==0"];
  }
  return t;
}

/** Deterministic persona by VU id so the user mix is stable: ~70% owner-side, ~25% tenant, ~5% admin. */
export function personaForVu() {
  const bucket = (exec.vu.idInTest - 1) % 100;
  const owner = envInt("MIX_OWNER", 70);
  const tenant = envInt("MIX_TENANT", 25);
  if (bucket < owner) return bucket % 10 === 9 ? "MANAGER" : "OWNER";
  if (bucket < owner + tenant) return "TENANT";
  return "SUPER_ADMIN";
}
