import { expect, test } from "@playwright/test";
import { DEMO_REFUSAL, clickNav, expectHealthyPage, loginAs, trackErrors } from "./helpers";

test.describe("TENANT journey", () => {
  test("navigates every portal section", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "TENANT");
    await expectHealthyPage(page);
    for (const label of ["Phòng của tôi", "Hợp đồng", "Hóa đơn", "Lịch sử trả tiền", "Điện nước", "Sửa chữa", "Thông báo", "Tài khoản", "Tổng quan"]) {
      await test.step(`portal → ${label}`, async () => {
        await clickNav(page, label);
        await expectHealthyPage(page);
      });
    }
    expect(errors).toEqual([]);
  });

  test("open invoice shows VietQR for the outstanding amount, no self-confirm button", async ({ page }) => {
    await loginAs(page, "TENANT");
    await page.goto("/portal/invoices");
    await page.locator("main a[href^='/portal/invoices/']").filter({ visible: true }).first().click(); // phones render cards; the desktop table is hidden
    await expectHealthyPage(page);
    await expect(page.getByRole("img", { name: /Mã VietQR/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /đã thanh toán|đã chuyển khoản|xác nhận thanh toán/i })).toHaveCount(0);
  });

  test("maintenance request: missing fields rejected, valid refused by demo", async ({ page }) => {
    await loginAs(page, "TENANT");
    await page.goto("/portal/maintenance");
    await page.getByRole("button", { name: "Gửi yêu cầu sửa chữa" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Gửi yêu cầu" }).click();
    await expect(dialog.getByText("Tiêu đề không được để trống")).toBeVisible();
    await dialog.getByLabel("Tiêu đề").fill("Bóng đèn phòng tắm hỏng");
    await dialog.getByLabel("Mô tả").fill("Bóng đèn không sáng từ tối qua.");
    await dialog.getByRole("button", { name: "Gửi yêu cầu" }).click();
    await expect(page.getByText(DEMO_REFUSAL)).toBeVisible();
  });

  test("notifications list renders", async ({ page }) => {
    await loginAs(page, "TENANT");
    await page.goto("/portal/notifications");
    await expect(page.locator("main").getByText("Có hóa đơn mới")).toBeVisible();
  });
});
