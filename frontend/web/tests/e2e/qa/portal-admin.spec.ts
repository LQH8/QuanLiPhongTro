import { expect, test } from "@playwright/test";
import { DEMO_REFUSAL, expectHealthyPage, loginAs, trackErrors } from "./helpers";

// Demo mode (DATA_MODE=demo): reads are the deterministic demo dataset, every write answers DEMO_READ_ONLY.

test.describe("portal (người thuê)", () => {
  test("home bill card shows the overdue invoice with a 'Quá hạn' badge", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "TENANT");
    await expectHealthyPage(page);
    // The demo renter still owes last month → the most urgent (overdue) invoice is on the card, not this month's.
    await expect(page.getByText("Quá hạn", { exact: false }).filter({ visible: true }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("contract page: renewal dialog is blocked while one is pending; move-out dialog submits (demo refuses)", async ({ page }) => {
    await loginAs(page, "TENANT");
    await page.goto("/portal/contract");
    await expectHealthyPage(page);
    // demo dataset has one pending renewal request → listed, and no second renewal button
    await expect(page.getByText("Yêu cầu đã gửi")).toBeVisible();
    await expect(page.getByText("Chờ chủ nhà phản hồi").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Yêu cầu gia hạn" })).toHaveCount(0);

    await page.getByRole("button", { name: "Báo chuyển đi" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel(/Ngày dự kiến trả phòng/)).toBeVisible();
    await dialog.getByLabel(/Lời nhắn cho chủ nhà/).fill("Mình chuyển công tác.");
    await dialog.getByRole("button", { name: "Gửi yêu cầu" }).click();
    await expect(page.getByText(DEMO_REFUSAL).first()).toBeVisible();
  });

  test("maintenance: rated repair shows stars; finished unrated repair opens the rating dialog", async ({ page }) => {
    await loginAs(page, "TENANT");
    await page.goto("/portal/maintenance");
    await expectHealthyPage(page);
    await expect(page.getByLabel(/Bạn đã đánh giá 4\/5 sao/)).toBeVisible();

    await page.getByRole("button", { name: /^Đánh giá sửa chữa:/ }).first().click();
    const dialog = page.getByRole("dialog", { name: "Đánh giá sửa chữa" });
    // submit without stars → client validation
    await dialog.getByRole("button", { name: "Gửi đánh giá" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await dialog.getByLabel("5 sao · Rất tốt").check({ force: true });
    await expect(dialog.getByText("Rất tốt", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Gửi đánh giá" }).click();
    await expect(page.getByText(DEMO_REFUSAL).first()).toBeVisible();
  });
});

test.describe("admin (quản trị nền tảng)", () => {
  test("overview hero is Homi's subscription revenue (MRR), with the monitoring link", async ({ page }) => {
    await loginAs(page, "SUPER_ADMIN");
    await expectHealthyPage(page);
    await expect(page.getByText(/Doanh thu Homi mỗi tháng \(MRR\)/)).toBeVisible();
    await expect(page.getByText(/Tiền phòng qua Homi tháng này/)).toBeVisible();
    await expect(page.getByRole("link", { name: /Giám sát hệ thống/ })).toBeVisible();
  });

  test("owners: lock dialog requires a reason; locked owner shows 'Đã khóa' and an unlock button", async ({ page }) => {
    await loginAs(page, "SUPER_ADMIN");
    await page.goto("/admin/owners");
    await expectHealthyPage(page);
    await expect(page.getByText("Đã khóa").filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Mở khóa" }).filter({ visible: true }).first()).toBeVisible();

    await page.getByRole("button", { name: "Khóa" }).filter({ visible: true }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: /Khóa tài khoản .+\?/ })).toBeVisible();
    const confirm = dialog.getByRole("button", { name: "Khóa tài khoản" });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel(/Lý do khóa/).fill("Vi phạm điều khoản sử dụng");
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(page.getByText(DEMO_REFUSAL).first()).toBeVisible();
  });

  test("plans: create and edit dialogs validate and submit (demo refuses)", async ({ page }) => {
    await loginAs(page, "SUPER_ADMIN");
    await page.goto("/admin/plans");
    await expectHealthyPage(page);

    await page.getByRole("button", { name: "Tạo gói" }).click();
    let dialog = page.getByRole("dialog", { name: "Tạo gói dịch vụ" });
    await dialog.getByLabel(/Mã gói/).fill("Bad Code!");
    await dialog.getByRole("button", { name: "Tạo gói" }).click();
    await expect(dialog.getByText(/Mã gói: 2–32 ký tự/)).toBeVisible();
    await dialog.getByLabel(/Mã gói/).fill("pro_plus");
    await dialog.getByLabel(/Tên gói/).fill("Pro Plus");
    await dialog.getByLabel(/Giá tháng/).fill("299000");
    await dialog.getByLabel(/Lượt AI mỗi tháng/).fill("2000");
    await dialog.getByRole("button", { name: "Tạo gói" }).click();
    await expect(page.getByText(DEMO_REFUSAL).first()).toBeVisible();
    await dialog.getByRole("button", { name: "Hủy" }).click();

    await page.getByRole("button", { name: /^Sửa gói / }).first().click();
    dialog = page.getByRole("dialog", { name: /^Sửa gói / });
    await expect(dialog.getByLabel(/Mã gói/)).toBeDisabled();
    await dialog.getByLabel(/Giá tháng/).fill("199000");
    await dialog.getByRole("button", { name: "Lưu gói" }).click();
    await expect(page.getByText(DEMO_REFUSAL).first()).toBeVisible();
  });

  test("monitoring page renders webhooks, AI usage and cron status", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "SUPER_ADMIN");
    await page.goto("/admin/monitoring");
    await expectHealthyPage(page);
    await expect(page.getByRole("heading", { name: "Giám sát hệ thống" })).toBeVisible();
    await expect(page.getByText("Webhook SePay").first()).toBeVisible();
    await expect(page.getByText("Chi phí ước tính")).toBeVisible();
    await expect(page.getByText("Đánh dấu hóa đơn quá hạn").first()).toBeVisible();
    await page.getByRole("link", { name: "30 ngày" }).click();
    await expect(page).toHaveURL(/days=30/);
    expect(errors).toEqual([]);
  });
});
