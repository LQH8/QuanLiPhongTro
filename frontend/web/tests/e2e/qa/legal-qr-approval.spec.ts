import { expect, test } from "@playwright/test";
import { expectHealthyPage, loginAs, trackErrors } from "./helpers";

test("sign-up links to readable terms and privacy pages; ticking the box still works", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/register");
  const terms = page.getByRole("link", { name: "điều khoản sử dụng" });
  await expect(terms).toHaveAttribute("href", "/terms");
  await expect(terms).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("link", { name: "chính sách bảo vệ dữ liệu cá nhân" })).toHaveAttribute("href", "/privacy");
  await page.locator("#su-terms").check();
  await expect(page.locator("#su-terms")).toBeChecked();

  await page.goto("/terms");
  await expect(page.getByRole("heading", { level: 1, name: "Điều khoản sử dụng" })).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "Chính sách dữ liệu" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Chính sách dữ liệu cá nhân" })).toBeVisible();
  await expect(page.getByText("180 ngày")).toBeVisible();
  await expectHealthyPage(page);
  expect(errors).toEqual([]);
});

test("landing footer links to both legal pages", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "Liên kết cuối trang" });
  await expect(footer.getByRole("link", { name: "Điều khoản sử dụng" })).toHaveAttribute("href", "/terms");
  await expect(footer.getByRole("link", { name: "Chính sách dữ liệu cá nhân" })).toHaveAttribute("href", "/privacy");
});

test("signing out from the account menu works with the mouse", async ({ page }) => {
  await loginAs(page, "OWNER");
  await page.goto("/dashboard");
  await page.getByRole("button", { name: /menu tài khoản/ }).click();
  await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("room QR page: the demo sample opens, a broken code says so", async ({ page }) => {
  await page.goto("/r/mau-demo");
  await expect(page.getByRole("heading", { name: "Đã quét mã phòng" })).toBeVisible();
  await page.goto("/r/abc");
  await expect(page.getByRole("heading", { name: "Mã QR không hợp lệ" })).toBeVisible();
});

test("OWNER: old room codes can be revoked after a confirmation (refused in demo)", async ({ page }) => {
  await loginAs(page, "OWNER");
  await page.goto("/dashboard/rooms");
  await page.locator('main a[href^="/dashboard/rooms/"]').first().click();
  await page.getByRole("button", { name: "In mã QR phòng" }).click();
  await page.getByRole("button", { name: "Hủy mã cũ" }).click();
  const confirm = page.getByRole("dialog", { name: /Hủy các mã cũ/ });
  await expect(confirm).toContainText("Mã vừa tạo vẫn dùng được");
  await confirm.getByRole("button", { name: "Hủy mã cũ" }).click();
  await expect(page.getByText(/Bản demo chỉ để xem/).first()).toBeVisible();
});
