import { expect, test, type Page } from "@playwright/test";
import { expectHealthyPage, trackErrors, type DemoRole } from "./helpers";

/** Biên bản nhận phòng / quyết toán cọc (demo build: read-only — saving shows the demo notice, nothing is written). */
async function asRole(page: Page, role: DemoRole) {
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await page.context().addCookies([{ name: "sh_demo_role", value: role, url: baseURL }]);
}

test("owner opens the move-in report of an active contract; saving in demo writes nothing", async ({ page }) => {
  const errors = trackErrors(page);
  await asRole(page, "OWNER");
  await page.goto("/dashboard/contracts");
  await expectHealthyPage(page);
  const open = page.getByRole("button", { name: "Nhận phòng" }).filter({ visible: true }).first();
  await expect(open).toBeVisible();
  await open.click();
  const dialog = page.getByRole("dialog", { name: /Biên bản nhận phòng/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("list", { name: "Các bước" })).toContainText("Đồng hồ và thiết bị");
  await dialog.getByLabel(/^Điện/).fill("120");
  await expect(dialog.getByRole("button", { name: "Thêm thiết bị khác" })).toBeVisible();
  await dialog.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(page.getByText(/Bản demo chỉ để xem/).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("renter contract page stays healthy and shows no owner handover controls", async ({ page }) => {
  const errors = trackErrors(page);
  await asRole(page, "TENANT");
  await page.goto("/portal/contract");
  await expectHealthyPage(page);
  await expect(page.getByRole("button", { name: "Nhận phòng" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Quyết toán cọc" })).toHaveCount(0);
  expect(errors).toEqual([]);
});
