/**
 * Tier A — application tier: real Next.js pages rendered by the web app at BASE_URL.
 * demo mode: authenticates with the `sh_demo_role` cookie (sample data, read-only).
 * supabase mode: replays session cookies created by tools/make-session-cookies.mjs (UNTESTED until Supabase exists).
 */
import http from "k6/http";
import { check } from "k6";
import exec from "k6/execution";
import { SharedArray } from "k6/data";
import { BASE_URL, DATA_MODE, env } from "./config.js";
import { authRedirects, http5xx, readLatency } from "./metrics.js";
import { think } from "./think.js";

const sessions =
  DATA_MODE === "supabase"
    ? new SharedArray("sessions", () => {
        // Path is resolved relative to THIS file; pass an absolute path to be safe.
        const list = JSON.parse(open(env("SESSIONS_FILE", "../results/sessions.json")));
        if (!Array.isArray(list) || list.length === 0) throw new Error("sessions.json is empty — run tools/make-session-cookies.mjs first");
        return list;
      })
    : [];

let signedInAs = null;

/** Attach the persona's session cookies to this VU's cookie jar (once per VU). */
export function signIn(persona) {
  if (signedInAs === persona) return;
  const jar = http.cookieJar();
  if (DATA_MODE === "demo") {
    jar.set(BASE_URL, "sh_demo_role", persona);
  } else {
    const pool = sessions.filter((s) => s.role === persona);
    if (pool.length === 0) throw new Error(`No session for role ${persona} in sessions.json`);
    const s = pool[(exec.vu.idInTest - 1) % pool.length];
    for (const c of s.cookies) jar.set(BASE_URL, c.name, c.value);
  }
  signedInAs = persona;
}

/** GET a page, record read latency, and verify the user was not bounced to /login or shown an error page. */
export function page(path, group) {
  const res = http.get(`${BASE_URL}${path}`, { tags: { group, kind: "read" }, redirects: 5 });
  readLatency.add(res.timings.duration, { group });
  http5xx.add(res.status === 0 || res.status >= 500, { group });
  const bounced = typeof res.url === "string" && res.url.includes("/login");
  if (bounced) authRedirects.add(1, { group });
  check(
    res,
    {
      [`${group}: 200`]: (r) => r.status === 200,
      [`${group}: authenticated`]: () => !bounced,
      [`${group}: no error page`]: (r) => typeof r.body === "string" && !r.body.includes("Không tải được dữ liệu"),
    },
    { group },
  );
  return res;
}

function firstLink(res, prefix) {
  if (typeof res.body !== "string") return null;
  const m = new RegExp(`href="(${prefix}[0-9a-f-]{36})"`).exec(res.body);
  return m ? m[1] : null;
}

/** One realistic owner/manager session: dashboard → rooms → invoices → invoice detail → … */
export function ownerJourney() {
  page("/dashboard", "owner_dashboard");
  think();
  page("/dashboard/rooms", "owner_rooms");
  think();
  const inv = page("/dashboard/invoices", "owner_invoices");
  think();
  const detail = firstLink(inv, "/dashboard/invoices/");
  if (detail) {
    page(detail, "owner_invoice_detail");
    think();
  }
  if (Math.random() < 0.5) {
    page("/dashboard/tenants", "owner_tenants");
    think();
  }
  if (Math.random() < 0.3) {
    page("/dashboard/payments", "owner_payments");
    think();
  }
}

export function tenantJourney() {
  page("/portal", "tenant_home");
  think();
  const inv = page("/portal/invoices", "tenant_invoices");
  think();
  const detail = firstLink(inv, "/portal/invoices/");
  if (detail) {
    page(detail, "tenant_invoice_detail");
    think();
  }
  if (Math.random() < 0.5) {
    page("/portal/utilities", "tenant_utilities");
    think();
  }
  if (Math.random() < 0.3) {
    page("/portal/notifications", "tenant_notifications");
    think();
  }
}

export function adminJourney() {
  page("/admin", "admin_overview");
  think();
  page("/admin/owners", "admin_owners");
  think();
  page("/admin/audit-logs", "admin_audit_logs");
  think();
}

export function journeyFor(persona) {
  if (persona === "TENANT") return tenantJourney();
  if (persona === "SUPER_ADMIN") return adminJourney();
  return ownerJourney();
}
