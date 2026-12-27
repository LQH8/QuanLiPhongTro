import { expect, test } from "@playwright/test";
import { clickNav, expectHealthyPage, loginAs, trackErrors } from "./helpers";

test.describe("SUPER_ADMIN journey", () => {
  test("navigates every admin section", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "SUPER_ADMIN");
    await expectHealthyPage(page);
    for (const label of ["Tài khoản", "Chủ nhà", "Xác minh", "Gói dịch vụ", "Giao dịch", "Báo cáo", "Nhật ký", "Cấu hình", "Tổng quan"]) {
      await test.step(`admin → ${label}`, async () => {
        await clickNav(page, label);
        await expectHealthyPage(page);
      });
    }
    expect(errors).toEqual([]);
  });

  test("verification review: reject requires a reason", async ({ page }) => {
    await loginAs(page, "SUPER_ADMIN");
    await page.goto("/admin/verifications");
    const reject = page.getByRole("button", { name: /Từ chối/ }).first();
    await reject.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const submit = dialog.getByRole("button", { name: "Từ chối hồ sơ", exact: true });
    await expect(submit, "cannot reject without a reason").toBeDisabled();
    await dialog.getByRole("textbox").first().fill("Ảnh giấy tờ bị mờ, vui lòng tải lại.");
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByText(/Bản demo chỉ để xem/)).toBeVisible();
  });

  test("accounts list managers and staff with their landlord; the log speaks plain words", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "SUPER_ADMIN");
    await page.goto("/admin/accounts");
    await page.getByRole("link", { name: /^Quản lý và nhân viên/ }).click();
    const main = page.locator("main");
    await expect(main.getByText("Lê Quốc Hưng").filter({ visible: true }).first()).toBeVisible();
    await expect(main.getByText(/^Mọi khu \(\d+\)$/).filter({ visible: true }).first()).toBeVisible();
    await expectHealthyPage(page);
    await page.goto("/admin/audit-logs");
    await expect(main.getByText("Chưa có nhật ký")).toBeVisible();
    await page.getByRole("link", { name: "Mọi thay đổi" }).click();
    await expect(main.getByText("Ghi nhận khoản thu").filter({ visible: true }).first()).toBeVisible();
    await expect(main.getByText("payment.confirmed")).toHaveCount(0);
    await expectHealthyPage(page);
    expect(errors).toEqual([]);
  });

  test("plans show the three subscription tiers", async ({ page }) => {
    await loginAs(page, "SUPER_ADMIN");
    await page.goto("/admin/plans");
    for (const plan of ["Miễn phí", "Chuyên nghiệp", "Doanh nghiệp"]) await expect(page.locator("main").getByText(plan).filter({ visible: true }).first()).toBeVisible();
  });
});
