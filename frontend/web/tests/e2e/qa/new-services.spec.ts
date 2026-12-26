import { expect, test } from "@playwright/test";
import { loginAs, trackErrors } from "./helpers";

/** Morning brief, vacancy link, PCCC checklist, residence reminder, tax estimate and the renter's data rights (demo). */
test.describe("New services", () => {
  test("owner reads the morning brief on request", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    const card = page.getByRole("region", { name: "Bản tin sáng" });
    await card.getByRole("button", { name: "Đọc bản tin" }).click();
    await expect(card.getByText("Tóm tắt tự động từ số liệu của bạn")).toBeVisible();
    await expect(card.getByRole("listitem").first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("the residence task leads to exactly that many renters", async ({ page }) => {
    await loginAs(page, "OWNER");
    const task = page.getByRole("link", { name: /người cần khai báo tạm trú/ });
    const count = Number((await task.innerText()).match(/\d+/)![0]);
    expect(count).toBeGreaterThan(0);
    await task.click();
    const chip = page.getByRole("link", { name: /^Cần khai báo tạm trú/ });
    await expect(chip).toHaveAttribute("aria-current", "page");
    await expect(chip).toContainText(String(count));
  });

  test("owner opens the PCCC checklist; demo refuses to save", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/properties");
    await page.getByRole("button", { name: /^PCCC \d\/6/ }).first().click();
    const dialog = page.getByRole("dialog", { name: /^Tự kiểm tra PCCC/ });
    await dialog.getByRole("checkbox", { name: /^Bình chữa cháy/ }).check();
    await dialog.getByRole("button", { name: "Lưu kết quả" }).click();
    await expect(page.getByText(/Bản demo chỉ để xem/)).toBeVisible();
  });

  test("reports show the tax estimate as reference only", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/reports");
    await expect(page.getByRole("heading", { name: /Thuế cho thuê nhà năm/ })).toBeVisible();
    await expect(page.getByText(/Chỉ để tham khảo/)).toBeVisible();
  });

  test("a visitor sees vacant rooms without signing in and must consent before booking", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/xem-phong/demo");
    await expect(page.getByRole("heading", { name: /phòng đang trống$/ })).toBeVisible();
    await page.getByRole("button", { name: "Gửi lịch hẹn" }).click();
    await expect(page.getByText("Cần đồng ý để chủ nhà liên hệ lại bạn")).toBeVisible();
    await page.getByLabel(/^Họ tên/).fill("Khách Xem");
    await page.getByLabel(/^Số điện thoại/).fill("0912000111");
    const at = new Date(Date.now() + 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 16);
    await page.getByLabel(/^Ngày giờ muốn xem/).fill(at);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Gửi lịch hẹn" }).click();
    await expect(page.getByText(/Đây là trang mẫu/)).toBeVisible();
    await expect(page.getByLabel(/^Họ tên/)).toHaveValue("Khách Xem");
    expect(errors).toEqual([]);
  });

  test("an unknown link says it is closed", async ({ page }) => {
    await page.goto("/xem-phong/0123456789abcdef");
    await expect(page.getByRole("heading", { name: "Link này không còn mở" })).toBeVisible();
  });

  test("renter's data rights: consent controls on the page, export needs a signed-in renter", async ({ page, request }) => {
    await loginAs(page, "TENANT");
    await page.goto("/portal/profile");
    await expect(page.getByText("Quyền dữ liệu của bạn")).toBeVisible();
    await expect(page.getByRole("button", { name: /Rút đồng ý|Tôi đồng ý/ })).toBeVisible();
    expect((await request.get("/api/portal/my-data")).status()).toBe(401);
    expect((await page.request.get("/api/portal/my-data")).status()).toBe(403); // demo: nothing real to export
  });
});
