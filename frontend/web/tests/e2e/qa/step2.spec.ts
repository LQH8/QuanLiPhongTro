import { expect, test, type Page } from "@playwright/test";
import { expectHealthyPage, trackErrors, type DemoRole } from "./helpers";

/**
 * Step 2 flows in demo mode: every new form opens pre-filled, validates, submits through the real server action and gets
 * the honest DEMO_READ_ONLY answer (one toast, nothing written, no crash). Desktop only — the phone layout is covered by
 * the responsive suite; these tests are about the flows.
 */
test.skip(({ isMobile }) => isMobile, "flow tests run on desktop");

const DEMO_TOAST = /Bản demo chỉ để xem/;

async function asRole(page: Page, role: DemoRole) {
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await page.context().addCookies([{ name: "sh_demo_role", value: role, url: baseURL }]);
}

async function submitAndExpectDemo(page: Page, submit: RegExp) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: submit }).click();
  await expect(page.getByText(DEMO_TOAST).first()).toBeVisible();
  // the dialog stays open with the typed values (nothing pretends to be saved)
  await expect(dialog).toBeVisible();
}

test("owner edits a renter and sees the 3 account states", async ({ page }) => {
  const errors = trackErrors(page);
  await asRole(page, "OWNER");
  await page.goto("/dashboard/tenants");
  await expectHealthyPage(page);
  await expect(page.getByText(/Đã mời/).first()).toBeVisible();
  await expect(page.getByText("Đã có tài khoản").first()).toBeVisible();

  await page.getByRole("button", { name: /^Sửa/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: /Sửa thông tin/ })).toBeVisible();
  // pre-filled from the current record; an empty CCCD field means "keep"
  await expect(dialog.getByLabel("Họ và tên")).not.toHaveValue("");
  await submitAndExpectDemo(page, /Lưu thay đổi/);
  expect(errors).toEqual([]);
});

test("edit form validates before calling the server", async ({ page }) => {
  await asRole(page, "OWNER");
  await page.goto("/dashboard/tenants");
  await page.getByRole("button", { name: /^Sửa/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Họ và tên").fill("");
  await dialog.getByRole("button", { name: /Lưu thay đổi/ }).click();
  await expect(dialog.getByText("Họ tên không được để trống")).toBeVisible();
  await expect(page.getByText(DEMO_TOAST)).toHaveCount(0);
});

test("owner invites a renter to the app", async ({ page }) => {
  await asRole(page, "OWNER");
  await page.goto("/dashboard/tenants");
  await page.getByRole("button", { name: /^Mời dùng app/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Email/).fill("nguoithue.moi@homi.example");
  await submitAndExpectDemo(page, /Tạo lời mời/);
});

test("owner edits a property and a room", async ({ page }) => {
  await asRole(page, "OWNER");
  await page.goto("/dashboard/properties");
  await page.getByRole("button", { name: /^Sửa/ }).first().click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: /Sửa khu trọ/ })).toBeVisible();
  await submitAndExpectDemo(page, /Lưu thay đổi/);

  await page.goto("/dashboard/rooms?view=table");
  await page.locator('a[href^="/dashboard/rooms/"]').first().click();
  await expect(page).toHaveURL(/\/dashboard\/rooms\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: /Sửa phòng/ }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: /Sửa phòng/ })).toBeVisible();
  await submitAndExpectDemo(page, /Lưu thay đổi/);
});

test("verification documents open only through the explicit view step", async ({ page }) => {
  await asRole(page, "OWNER");
  await page.goto("/dashboard/settings");
  await expect(page.getByText("Xác minh chủ nhà")).toBeVisible();
  const doc = page.getByRole("button", { name: /Giấy tờ 1/ });
  if (await doc.count()) {
    await doc.first().click();
    await expect(page.getByText(/Bản demo không có tệp thật/)).toBeVisible();
  }
  // no document is ever embedded
  await expect(page.locator('img[src*="verification"], iframe, embed, object')).toHaveCount(0);

  await asRole(page, "SUPER_ADMIN");
  await page.goto("/admin/verifications");
  await page.getByRole("button", { name: /Giấy tờ 1/ }).first().click();
  await expect(page.getByText(/Bản demo không có tệp thật/)).toBeVisible();
});

test("invitations: public explanation, then confirm before accepting", async ({ page }) => {
  await page.goto("/invitations");
  await expect(page.getByRole("link", { name: "Đã có tài khoản, đăng nhập" })).toHaveAttribute("href", /\/login\?next=%2Finvitations|\/login\?next=\/invitations/);

  await asRole(page, "TENANT");
  await page.goto("/invitations");
  await expectHealthyPage(page);
  await expect(page.getByText("Mẫu").first()).toBeVisible();
  await page.getByRole("button", { name: "Nhận lời mời" }).first().click();
  const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(confirm.getByRole("heading", { name: /Nhận lời mời của/ })).toBeVisible();
  await confirm.getByRole("button", { name: "Nhận lời mời" }).click();
  await expect(page.getByText(DEMO_TOAST).first()).toBeVisible();
  await expect(page).toHaveURL(/\/invitations$/);
});
