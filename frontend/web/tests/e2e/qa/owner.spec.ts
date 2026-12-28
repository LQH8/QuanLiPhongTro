import { expect, test } from "@playwright/test";
import { DEMO_REFUSAL, clickNav, expectHealthyPage, loginAs, trackErrors } from "./helpers";

test.describe("OWNER journey", () => {
  test("navigates every dashboard section via the top navigation", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await expect(page.getByText("Dữ liệu mẫu", { exact: false }).first()).toBeVisible();
    await expectHealthyPage(page);
    for (const label of ["Khu nhà trọ", "Tòa nhà", "Phòng", "Khách thuê", "Hợp đồng", "Điện nước", "Hóa đơn", "Thu tiền", "Sửa chữa", "Nhân viên", "Báo cáo", "Trợ lý AI", "Gói dịch vụ", "Cài đặt", "Tổng quan"]) {
      await test.step(`nav → ${label}`, async () => {
        await clickNav(page, label);
        await expectHealthyPage(page);
      });
    }
    expect(errors).toEqual([]);
  });

  test("home shows the quick jobs, unpaid list and room map", async ({ page, isMobile }) => {
    await loginAs(page, "OWNER");
    const quick = page.getByRole("navigation", { name: "Việc nhanh" });
    for (const job of ["Ghi điện nước", "Lập hóa đơn", "Thu tiền", "Thêm khách", "Sửa chữa"]) {
      await expect(quick.getByRole("link", { name: new RegExp(`^${job}`) })).toBeVisible();
    }
    await expect(page.getByRole("heading", { name: /^Chưa đóng tiền/ })).toBeVisible();
    // phones get a per-status room summary instead of the ~2.000px tall map
    await expect(page.getByRole("heading", { name: isMobile ? "Phòng" : "Sơ đồ phòng", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/^Chào /);
  });

  test("reports page shows KPIs consistent with data", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/reports");
    const main = page.locator("main");
    for (const kpi of ["Tỷ lệ lấp đầy", "Đã thu trong", "Tỷ lệ thu"]) await expect(main.getByText(kpi).filter({ visible: true }).first()).toBeVisible();
    await expect(main.getByText(/\d+(,\d+)?\s?%/).first()).toBeVisible();
  });

  test("create property: validation then honest demo refusal", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/properties");
    await page.getByRole("button", { name: "Thêm khu trọ" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await test.step("missing data → field errors, dialog stays open", async () => {
      await dialog.getByRole("button", { name: "Lưu khu trọ" }).click();
      await expect(dialog.getByText("Tên khu trọ không được để trống")).toBeVisible();
      await expect(dialog.getByText("Địa chỉ không được để trống")).toBeVisible();
    });
    await test.step("valid data → server action → DEMO_READ_ONLY toast", async () => {
      await dialog.getByLabel("Tên khu trọ").fill("Khu QA Tự Động");
      await dialog.getByLabel("Địa chỉ").fill("1 Đường Kiểm Thử");
      await dialog.getByLabel("Tỉnh/Thành phố").fill("Hà Nội");
      await dialog.getByRole("button", { name: "Lưu khu trọ" }).click();
      await expect(page.getByText(DEMO_REFUSAL)).toBeVisible();
    });
    await test.step("Esc closes the modal", async () => {
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });
  });

  test("create room: missing code + negative rent rejected", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/rooms");
    await page.getByRole("button", { name: "Thêm phòng" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Giá thuê (đồng/tháng)").fill("-1000");
    await dialog.getByRole("button", { name: "Lưu phòng" }).click();
    await expect(dialog.getByText("Nhập mã phòng")).toBeVisible();
    await expect(dialog.getByText("Số tiền không được âm")).toBeVisible();
    await dialog.getByLabel("Mã phòng").fill("QA101");
    await dialog.getByLabel("Giá thuê (đồng/tháng)").fill("3500000");
    await dialog.getByRole("button", { name: "Lưu phòng" }).click();
    await expect(page.getByText(DEMO_REFUSAL)).toBeVisible();
  });

  test("room list filter + room detail", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/rooms?status=vacant");
    await expectHealthyPage(page);
    await page.goto("/dashboard/rooms");
    await page.locator("main a[href^='/dashboard/rooms/']").first().click();
    await expect(page).toHaveURL(/\/dashboard\/rooms\/[0-9a-f-]{36}$/);
    await expectHealthyPage(page);
  });

  test("add tenant: invalid phone + CCCD without consent rejected", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/tenants");
    await page.getByRole("button", { name: "Thêm người thuê" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Họ và tên").fill("Nguyễn QA");
    await dialog.getByLabel("Số điện thoại").fill("12345");
    await dialog.getByLabel("Số CCCD").fill("001099012345");
    await dialog.getByRole("button", { name: "Lưu người thuê" }).click();
    await expect(dialog.getByText(/Số điện thoại không hợp lệ/)).toBeVisible();
    await expect(dialog.getByText(/Cần người thuê ký đồng ý/)).toBeVisible();
  });

  test("create contract: end date before start rejected", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/contracts");
    await expect(page.getByRole("button", { name: "Tạo hợp đồng" }).first()).toBeEnabled();
    await page.getByRole("button", { name: "Tạo hợp đồng" }).first().click();
    const dialog = page.getByRole("dialog");
    // nothing is preselected: a wrong room or renter would be saved by one careless click
    await expect(dialog.locator("#c-room")).toHaveValue("");
    await dialog.locator("#c-room").selectOption({ index: 1 });
    await dialog.getByLabel("Ngày bắt đầu").fill("2026-12-10");
    await dialog.getByLabel("Ngày kết thúc").fill("2026-11-10");
    await dialog.getByRole("button", { name: "Tạo hợp đồng" }).click();
    await expect(dialog.getByText("Ngày kết thúc phải sau ngày bắt đầu")).toBeVisible();
  });

  test("utility reading: decreasing meter rejected, valid refused by demo", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/utilities");
    await page.getByRole("button", { name: "Ghi chỉ số" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Chỉ số cũ").fill("500");
    await dialog.getByLabel("Chỉ số mới").fill("450");
    await dialog.getByRole("button", { name: "Lưu chỉ số" }).click();
    await expect(dialog.getByRole("alert").filter({ hasText: "Chỉ số mới phải lớn hơn hoặc bằng chỉ số cũ" }).first()).toBeVisible();
    await dialog.getByLabel("Chỉ số mới").fill("620");
    await dialog.getByRole("button", { name: "Lưu chỉ số" }).click();
    await expect(page.getByText(DEMO_REFUSAL)).toBeVisible();
  });

  test("generate invoices + invoice detail with VietQR + cash payment validation", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/invoices");
    await page.getByRole("button", { name: "Lập hóa đơn tháng" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Lập hóa đơn" }).click();
    await expect(page.getByText(DEMO_REFUSAL)).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/dashboard/invoices?tab=unpaid");
    await page.getByRole("link", { name: /^Hóa đơn HD/ }).first().click();
    await expectHealthyPage(page);
    await expect(page.getByRole("img", { name: /Mã VietQR/ })).toBeVisible();
    await expect(page.locator("main").getByText(/^SH[0-9A-Z]{8}$/).first()).toBeVisible();

    await page.getByRole("button", { name: "Ghi nhận đã thu" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Số tiền (đồng)").fill("0");
    await dialog.getByRole("button", { name: "Xác nhận đã thu" }).click();
    await expect(dialog.getByText("Số tiền phải lớn hơn 0")).toBeVisible();
  });

  test("reports page renders revenue data", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/reports");
    await expectHealthyPage(page);
    await expect(page.locator("main").getByText(/₫/).first()).toBeVisible();
  });
});
