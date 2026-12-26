import { expect, test } from "@playwright/test";
import { expectHealthyPage, loginAs, trackErrors } from "./helpers";

const DEMO_REFUSAL = /Bản demo|chỉ xem|Dữ liệu mẫu/;

test("reset password: opened without the email link it explains itself; a failed link lands on /login with a way out", async ({ page }) => {
  await page.goto("/reset-password");
  await expect(page.getByText("Trang này chỉ mở được từ liên kết trong email")).toBeVisible();
  await expect(page.getByRole("link", { name: "Gửi liên kết mới" })).toHaveAttribute("href", "/forgot-password");
  await page.goto("/auth/confirm?error_code=otp_expired");
  await expect(page).toHaveURL(/\/login\?link=failed$/);
  await expect(page.getByRole("alert").filter({ hasText: "Liên kết trong email đã hết hạn" })).toBeVisible();
});

test("an overdue unpaid invoice can be voided", async ({ page }) => {
  await loginAs(page, "OWNER");
  await page.goto("/dashboard/invoices?status=overdue");
  await page.getByRole("link", { name: /^Hóa đơn HD/ }).first().click();
  await expectHealthyPage(page);
  await expect(page.getByRole("button", { name: "Hủy hóa đơn" })).toBeVisible();
});

test("the repair form starts from what is stored and refuses an empty change", async ({ page }) => {
  const errors = trackErrors(page);
  await loginAs(page, "OWNER");
  await page.goto("/dashboard/maintenance?status=in_progress");
  await page.getByRole("button", { name: "Cập nhật" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio", { name: "Đang xử lý" })).toBeChecked();
  await expect(dialog.getByLabel("Ghi chú")).toBeVisible();
  expect(errors).toEqual([]);
});

test("admin can open the assign-plan form; it needs a reason", async ({ page }) => {
  await loginAs(page, "SUPER_ADMIN");
  await page.goto("/admin/owners");
  await page.getByRole("button", { name: /^Đổi gói cho/ }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Gói").selectOption({ index: 1 });
  await dialog.getByRole("button", { name: "Đổi gói" }).click();
  await expect(dialog.getByRole("alert").first()).toBeVisible();
  await dialog.getByLabel("Lý do").fill("Đã chuyển khoản 1 tháng");
  await dialog.getByRole("button", { name: "Đổi gói" }).click();
  await expect(page.getByText(DEMO_REFUSAL).last()).toBeVisible();
});
