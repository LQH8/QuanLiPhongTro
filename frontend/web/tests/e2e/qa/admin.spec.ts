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

  test("plans show the three subscription tiers", async ({ page }) => {
    await loginAs(page, "SUPER_ADMIN");
    await page.goto("/admin/plans");
    for (const plan of ["Miễn phí", "Chuyên nghiệp", "Doanh nghiệp"]) await expect(page.locator("main").getByText(plan).filter({ visible: true }).first()).toBeVisible();
  });
});
