import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { DemoRole } from "./helpers";

/**
 * Accessibility smoke (A11Y-001): axe-core WCAG 2.1 A/AA rules on the main screens of every role, desktop + phone.
 * Fails on "serious"/"critical" violations; "minor"/"moderate" ones are attached to the report so they stay visible.
 */
const PAGES: Array<{ role: DemoRole | null; path: string }> = [
  { role: null, path: "/" },
  { role: null, path: "/login" },
  { role: null, path: "/register" },
  { role: null, path: "/terms" },
  { role: null, path: "/privacy" },
  { role: null, path: "/xem-phong/demo" },
  { role: "OWNER", path: "/dashboard" },
  { role: "OWNER", path: "/dashboard/vacancy" },
  { role: "OWNER", path: "/dashboard/properties" },
  { role: "OWNER", path: "/dashboard/rooms" },
  { role: "OWNER", path: "/dashboard/invoices" },
  { role: "OWNER", path: "/dashboard/utilities" },
  { role: "OWNER", path: "/dashboard/payments" },
  { role: "OWNER", path: "/dashboard/tenants" },
  { role: "OWNER", path: "/dashboard/reports" },
  { role: "OWNER", path: "/dashboard/settings" },
  { role: "OWNER", path: "/invitations" },
  { role: "TENANT", path: "/portal" },
  { role: "TENANT", path: "/portal/invoices" },
  { role: "TENANT", path: "/portal/maintenance" },
  { role: "TENANT", path: "/portal/profile" },
  { role: "SUPER_ADMIN", path: "/admin" },
  { role: "SUPER_ADMIN", path: "/admin/verifications" },
];

async function asRole(page: Page, role: DemoRole | null) {
  if (!role) return;
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await page.context().addCookies([{ name: "sh_demo_role", value: role, url: baseURL }]);
}

for (const { role, path } of PAGES) {
  test(`a11y ${role ?? "public"} ${path}`, async ({ page }) => {
    await asRole(page, role);
    await page.goto(path);
    await expect(page.locator("main").first()).toBeVisible();
    await page.waitForLoadState("networkidle");

    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const summary = violations.map((v) => `${v.impact ?? "?"} ${v.id}: ${v.help} (${v.nodes.length}) → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
    if (summary.length) await test.info().attach("axe-violations", { body: summary.join("\n"), contentType: "text/plain" });

    const blocking = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(blocking.map((v) => summary[violations.indexOf(v)]), "serious/critical axe violations").toEqual([]);
  });
}
