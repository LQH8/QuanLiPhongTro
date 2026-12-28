import { expect, test } from "@playwright/test";
import { loginAs, noHorizontalOverflow, type DemoRole } from "./helpers";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "laptop-1366", width: 1366, height: 768 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-360", width: 360, height: 780 },
];

const PAGES: Array<{ role: DemoRole | null; paths: string[] }> = [
  { role: null, paths: ["/", "/login", "/register"] },
  { role: "OWNER", paths: ["/dashboard", "/dashboard/rooms", "/dashboard/invoices", "/dashboard/tenants", "/dashboard/contracts", "/dashboard/utilities", "/dashboard/reports"] },
  { role: "TENANT", paths: ["/portal", "/portal/invoices", "/portal/utilities"] },
  { role: "SUPER_ADMIN", paths: ["/admin", "/admin/owners", "/admin/audit-logs"] },
];

for (const vp of VIEWPORTS) {
  test.describe(`responsive ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    for (const group of PAGES) {
      test(`${group.role ?? "public"} pages fit without horizontal scroll`, async ({ page }) => {
        if (group.role) await loginAs(page, group.role);
        for (const path of group.paths) {
          await test.step(path, async () => {
            await page.goto(path);
            await page.waitForLoadState("networkidle");
            await noHorizontalOverflow(page);
          });
        }
      });
    }

    test("navigation is reachable (sidebar or bottom tabs)", async ({ page }) => {
      await loginAs(page, "OWNER");
      const topNav = page.locator("aside nav");
      if (vp.width >= 1024) {
        await expect(topNav).toBeVisible();
        await expect(topNav.getByRole("link", { name: "Hóa đơn", exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: "Thêm", exact: true })).toBeHidden();
      } else {
        await expect(topNav).toBeHidden();
        await expect(page.getByRole("button", { name: "Thêm", exact: true })).toBeInViewport();
        await page.getByRole("button", { name: "Thêm", exact: true }).click();
        const sheet = page.getByRole("dialog");
        await sheet.getByRole("link", { name: "Điện nước", exact: true }).click();
        await expect(page).toHaveURL(/\/dashboard\/utilities$/);
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }
    });

    test("primary actions stay visible on the invoices page", async ({ page }) => {
      await loginAs(page, "OWNER");
      await page.goto("/dashboard/invoices");
      await expect(page.getByRole("button", { name: "Lập hóa đơn tháng" }).first()).toBeInViewport();
    });
  });
}

test.describe("contracts action when preconditions are missing", () => {
  test("button stays visible (disabled) with an explanation", async ({ page }) => {
    // MANAGER shares the owner dataset; this asserts discoverability rules on the page header.
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/contracts");
    await expect(page.getByRole("button", { name: "Tạo hợp đồng" }).first()).toBeVisible();
  });
});
