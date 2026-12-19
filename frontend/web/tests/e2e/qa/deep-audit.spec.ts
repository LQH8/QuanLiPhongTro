import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expectHealthyPage, trackErrors, type DemoRole } from "./helpers";

/**
 * Regression tests for docs/DEEP_AUDIT.md findings that are visible in the UI (demo build, both projects).
 */
async function asRole(page: Page, role: DemoRole) {
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await page.context().addCookies([{ name: "sh_demo_role", value: role, url: baseURL }]);
}

test("contracts past their end date are shown as 'Hết hạn', not counted as active (B-L4)", async ({ page }) => {
  const errors = trackErrors(page);
  await asRole(page, "OWNER");
  await page.goto("/dashboard/contracts");
  await expectHealthyPage(page);
  const expiredTab = page.getByRole("link", { name: /^Hết hạn/ }).filter({ visible: true }).first();
  await expect(expiredTab).toBeVisible();
  await expiredTab.click();
  await expect(page).toHaveURL(/status=expired/);
  const cards = page.locator("main li").filter({ visible: true });
  expect(await cards.count()).toBeGreaterThan(0);
  // none of them claims to be signed and running
  await expect(page.locator("main").getByText(/^Đã ký · đến/).filter({ visible: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("payments queue rows stay readable on a phone (V-payments)", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout only");
  await asRole(page, "OWNER");
  await page.goto("/dashboard/payments");
  await expectHealthyPage(page);
  const rows = page.getByRole("list", { name: "Giao dịch cần ghép tay" }).getByRole("listitem");
  expect(await rows.count()).toBeGreaterThan(0);
  const title = rows.first().locator("span.font-semibold").first();
  const box = await title.boundingBox();
  // the transfer content used to collapse to a single letter next to the amount
  expect(box?.width ?? 0).toBeGreaterThan(150);
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
});

for (const [role, path] of [
  ["OWNER", "/dashboard/payments"],
  ["OWNER", "/dashboard/contracts"],
  ["TENANT", "/portal"],
] as const) {
  test(`axe: ${path} has no serious/critical violations in dark mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await asRole(page, role);
    await page.goto(path);
    await expectHealthyPage(page);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const bad = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}
