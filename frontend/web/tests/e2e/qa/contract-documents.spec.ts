import { expect, test } from "@playwright/test";
import { loginAs, trackErrors } from "./helpers";

/**
 * Văn bản hợp đồng (Luật Nhà ở 2023): the landlord opens "Văn bản & chữ ký", previews the A4 contract built from the
 * current records, and the renter's portal shows the document status. Demo never issues or signs anything.
 */
test.describe("Contract documents", () => {
  test("owner previews the contract document from the contracts page", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/contracts?status=active");
    await page.getByRole("button", { name: /^Văn bản và chữ ký hợp đồng/ }).first().click();
    const dialog = page.getByRole("dialog", { name: /^Văn bản hợp đồng/ });
    await expect(dialog.getByText("Chưa lập văn bản hợp đồng.", { exact: false })).toBeVisible();
    const preview = dialog.getByRole("link", { name: "Xem trước" });
    const href = await preview.getAttribute("href");
    expect(href).toMatch(/^\/print\/contract\/[0-9a-f-]{36}\?preview=1$/);

    await page.goto(href!);
    await expect(page.getByRole("heading", { level: 1, name: "HỢP ĐỒNG THUÊ NHÀ Ở (PHÒNG TRỌ)" })).toBeVisible();
    await expect(page.getByText("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM")).toBeVisible();
    await expect(page.getByText(/Bản xem trước — chưa phát hành/)).toBeVisible();
    await expect(page.getByRole("region", { name: "Các bên" }).getByText("Bên cho thuê", { exact: false }).first()).toBeVisible();
    // the demo landlord has no address on file → the legally required gap is called out before issuing
    await expect(page.getByText(/Còn thiếu thông tin bắt buộc/)).toContainText("Địa chỉ của bên cho thuê");
    expect(errors).toEqual([]);
  });

  test("a malformed contract id is refused", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/print/contract/not-a-contract");
    await expect(page.getByText("Đường dẫn không hợp lệ.")).toBeVisible();
  });

  test("renter sees the document status in the portal", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "TENANT");
    await page.goto("/portal/contract");
    await expect(page.getByText("Văn bản hợp đồng", { exact: true })).toBeVisible();
    await expect(page.getByText(/Chủ nhà chưa lập văn bản hợp đồng trên Homi/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("ending a contract unilaterally asks for a legal ground and the notice day", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/contracts?status=active");
    await page.getByRole("button", { name: "Trả phòng" }).first().click();
    const dialog = page.getByRole("dialog", { name: /^Trả phòng/ });
    const type = dialog.getByRole("combobox", { name: "Hình thức chấm dứt" });
    await expect(type).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: /Căn cứ/ })).toHaveCount(0);
    await type.selectOption("owner_unilateral");
    const ground = dialog.getByRole("combobox", { name: /Căn cứ/ });
    await expect(ground.locator("option", { hasText: /không trả tiền thuê từ 03 tháng/ })).toHaveCount(1);
    await expect(dialog.getByText(/Phải báo trước 30 ngày: chấm dứt sớm nhất ngày/)).toBeVisible();
    await dialog.getByLabel(/Lý do trả phòng/).fill("Khách cho người khác thuê lại phòng");
    await dialog.getByRole("button", { name: /Chấm dứt và quyết toán/ }).click();
    await expect(dialog.getByText("Chọn căn cứ theo Điều 172")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("renter's early move-out request reminds them of the notice period", async ({ page }) => {
    await loginAs(page, "TENANT");
    await page.goto("/portal/contract");
    await page.getByRole("button", { name: /Báo chuyển đi/ }).click();
    const dialog = page.getByRole("dialog");
    const date = dialog.locator('input[type="date"]');
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    await date.fill(tomorrow);
    await expect(dialog.getByRole("note")).toContainText("Điều 172");
  });
});
