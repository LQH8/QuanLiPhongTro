import { expect, test, type Page } from "@playwright/test";
import { expectHealthyPage, trackErrors, type DemoRole } from "./helpers";

/**
 * Demo-mode wiring of the edit dialogs (pre-filled from the current record), the owner's "Hồ sơ xác minh" section and
 * the invitee path for a visitor who is not signed in yet (/invitations → register/login → back to /invitations).
 * Complements qa/step2.spec.ts. Desktop only — the phone layout is covered by the responsive suite.
 */
test.skip(({ isMobile }) => isMobile, "flow tests run on desktop");

const DEMO_TOAST = /Bản demo chỉ để xem/;

async function asRole(page: Page, role: DemoRole) {
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await page.context().addCookies([{ name: "sh_demo_role", value: role, url: baseURL }]);
}

test("room edit dialog is pre-filled with the room's own values; saving in demo is read-only", async ({ page }) => {
  const errors = trackErrors(page);
  await asRole(page, "OWNER");
  await page.goto("/dashboard/rooms?view=table");
  await page.locator('a[href^="/dashboard/rooms/"]').first().click();
  // first visit compiles the route in dev — allow for it
  await expect(page).toHaveURL(/\/dashboard\/rooms\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  await expectHealthyPage(page);
  await page.getByRole("button", { name: /Sửa phòng/ }).click();
  const dialog = page.getByRole("dialog");
  const heading = await dialog.getByRole("heading", { name: /Sửa phòng/ }).textContent();
  const code = heading?.replace(/^Sửa phòng\s*/, "").trim() ?? "";
  expect(code.length).toBeGreaterThan(0);
  await expect(dialog.getByLabel("Mã phòng")).toHaveValue(code);
  await expect(dialog.getByLabel(/Giá thuê/)).not.toHaveValue("");
  await dialog.getByRole("button", { name: /Lưu thay đổi/ }).click();
  await expect(page.getByText(DEMO_TOAST).first()).toBeVisible();
  await expect(dialog).toBeVisible();
  expect(errors).toEqual([]);
});

test("property edit dialog is pre-filled; saving in demo is read-only", async ({ page }) => {
  await asRole(page, "OWNER");
  await page.goto("/dashboard/properties");
  await page.getByRole("button", { name: /^Sửa/ }).first().click();
  const dialog = page.getByRole("dialog");
  const heading = await dialog.getByRole("heading", { name: /Sửa khu trọ/ }).textContent();
  await expect(dialog.getByLabel("Tên khu trọ")).toHaveValue(heading?.replace(/^Sửa khu trọ\s*/, "").trim() ?? "");
  await expect(dialog.getByLabel("Địa chỉ")).not.toHaveValue("");
  await dialog.getByRole("button", { name: /Lưu thay đổi/ }).click();
  await expect(page.getByText(DEMO_TOAST).first()).toBeVisible();
});

test("renter edit keeps CCCD private: empty field, only the last 4 digits shown", async ({ page }) => {
  await asRole(page, "OWNER");
  await page.goto("/dashboard/tenants");
  await page.getByRole("button", { name: /^Sửa/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Họ và tên")).not.toHaveValue("");
  await expect(dialog.getByLabel(/Số CCCD mới/)).toHaveValue("");
  // never a full 12-digit CCCD anywhere in the dialog
  expect(await dialog.innerText()).not.toMatch(/\b\d{12}\b/);
  await dialog.getByRole("button", { name: /Lưu thay đổi/ }).click();
  await expect(page.getByText(DEMO_TOAST).first()).toBeVisible();
});

test("settings shows the owner's Hồ sơ xác minh section with its status", async ({ page }) => {
  await asRole(page, "OWNER");
  await page.goto("/dashboard/settings");
  await expectHealthyPage(page);
  const section = page.getByRole("region", { name: /Hồ sơ xác minh/ });
  await expect(section).toBeVisible();
  await expect(section.getByText(/Chưa gửi hồ sơ|Đang chờ duyệt|Đã xác minh|Bị từ chối/).first()).toBeVisible();
});

test("managers do not see the owner verification section", async ({ page }) => {
  await asRole(page, "MANAGER");
  const res = await page.goto("/dashboard/settings");
  // settings.manage is owner-only: either redirected away or rendered without the section
  expect(res?.status() ?? 200).toBeLessThan(500);
  await expect(page.getByRole("region", { name: /Hồ sơ xác minh/ })).toHaveCount(0);
});

test("signed-out invitation page links to register/login and comes back to /invitations", async ({ page }) => {
  await page.goto("/invitations");
  await expect(page.getByRole("heading", { name: /Bạn được mời dùng Homi/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Tạo tài khoản người thuê/ })).toHaveAttribute("href", "/register?as=TENANT&next=/invitations");
  await expect(page.getByRole("link", { name: /Tạo tài khoản nhân viên/ })).toHaveAttribute("href", "/register?as=EMPLOYEE&next=/invitations");

  await page.getByRole("link", { name: /Tạo tài khoản người thuê/ }).click();
  await expect(page).toHaveURL(/\/register\?as=TENANT/);
  await expect(page.getByRole("radio", { name: /Người thuê/ })).toBeChecked();
  await expect(page.getByText(/tạo tài khoản để nhận lời mời/)).toBeVisible();
  await expect(page.getByRole("link", { name: /^Đăng nhập$/ })).toHaveAttribute("href", "/login?next=%2Finvitations");

  await page.getByRole("link", { name: /^Đăng nhập$/ }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Finvitations/);
  await expect(page.getByRole("link", { name: /Đăng ký miễn phí/ })).toHaveAttribute("href", "/register?next=%2Finvitations");
});

test("invited employee signs up without choosing a role; the server accepts the EMPLOYEE type (demo: read-only)", async ({ page }) => {
  await page.goto("/register?as=EMPLOYEE&next=/invitations");
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByText(/quản lý \/ nhân viên/)).toBeVisible();
  await page.locator("#su-name").fill("Trần Nhân Viên");
  await page.locator("#su-email").fill("nhanvien.moi@homi.example");
  await page.locator("#su-phone").fill("0912345678");
  await page.locator("#su-password").fill("abc12345");
  await page.locator("#su-confirm").fill("abc12345");
  await page.getByLabel(/Tôi đồng ý/).check();
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  // passed client + server validation (an unknown type would be a field error) → honest demo refusal
  await expect(page.getByText(/Bản demo không tạo tài khoản thật/).first()).toBeVisible();
});

test("an off-site next is dropped from the auth links (SEC-003)", async ({ page }) => {
  await page.goto("/register?as=TENANT&next=https://evil.example/");
  await expect(page.getByRole("link", { name: /^Đăng nhập$/ })).toHaveAttribute("href", "/login");
  await page.goto("/login?next=//evil.example");
  await expect(page.getByRole("link", { name: /Đăng ký miễn phí/ })).toHaveAttribute("href", "/register");
});
