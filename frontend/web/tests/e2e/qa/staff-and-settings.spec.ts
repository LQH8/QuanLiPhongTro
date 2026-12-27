import { expect, test, type Page } from "@playwright/test";
import { expectHealthyPage, loginAs, trackErrors } from "./helpers";

const DEMO_REFUSAL = /Bản demo|chỉ xem|Dữ liệu mẫu/;

/** STAFF is not on the /login picker: sign in as the owner, then switch the demo cookie. */
async function asStaff(page: Page) {
  await loginAs(page, "OWNER");
  const cookie = (await page.context().cookies()).find((c) => c.name === "sh_demo_role")!;
  await page.context().addCookies([{ ...cookie, value: "STAFF" }]);
}

test("STAFF: dashboard shows their jobs, no money totals and no buttons that would be refused", async ({ page }) => {
  const errors = trackErrors(page);
  await asStaff(page);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Việc hôm nay" })).toBeVisible();
  const main = page.locator("main");
  for (const text of [/^Đã thu/, "Tiền đã thu 6 tháng", "Vừa thu", "Bản tin sáng", "Lập hóa đơn", "Thêm khách", "Xem báo cáo"]) await expect(main.getByText(text)).toHaveCount(0);
  for (const path of ["payments", "contracts", "reports"]) await expect(main.locator(`a[href^="/dashboard/${path}"]`)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("STAFF: invoice, renters and room pages stay honest about what they cannot see", async ({ page }) => {
  await asStaff(page);
  await page.goto("/dashboard/invoices?status=overdue");
  await page.getByRole("link", { name: /^Hóa đơn HD/ }).first().click();
  await expect(page.getByText("Chỉ chủ nhà và quản lý xem được từng lần thu tiền.")).toBeVisible();
  await expect(page.getByText("Chưa cài tài khoản nhận tiền")).toHaveCount(0);
  await page.goto("/dashboard/tenants");
  await expectHealthyPage(page);
  await expect(page.getByText("Cần khai báo tạm trú")).toHaveCount(0);
  await expect(page.locator('main a[href^="/dashboard/contracts"]')).toHaveCount(0);
  await page.goto("/dashboard/settings");
  await expect(page).toHaveURL(/\/dashboard\?forbidden=1$/);
});

test("OWNER: edit an employee, withdraw an invitation, invite a manager without choosing properties", async ({ page }) => {
  await loginAs(page, "OWNER");
  await page.goto("/dashboard/employees");
  await page.getByRole("button", { name: "Sửa Phạm Văn Tâm" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Họ và tên")).toHaveValue("Phạm Văn Tâm");
  await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await dialog.getByRole("checkbox", { checked: true }).uncheck();
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog.getByText("Chọn ít nhất một khu trọ")).toBeVisible();
  await dialog.getByRole("radio", { name: "Quản lý" }).check();
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByText(DEMO_REFUSAL).last()).toBeVisible();
  await dialog.getByRole("button", { name: "Hủy" }).click();
  await page.getByRole("button", { name: "Hủy lời mời Võ Ngọc Mai" }).click();
  await expect(page.getByRole("dialog", { name: /Hủy lời mời Võ Ngọc Mai/ })).toBeVisible();
});

test("OWNER: rates, services and bank account can be edited from Cài đặt", async ({ page }) => {
  await loginAs(page, "OWNER");
  await page.goto("/dashboard/settings");
  await page.getByRole("button", { name: "Sửa giá điện nước" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Lưu giá điện nước" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Sửa dịch vụ" }).click();
  await expect(page.getByRole("dialog").getByLabel("Gắn các dịch vụ đang bật cho tất cả phòng hiện có")).not.toBeChecked();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Thêm tài khoản" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Lưu tài khoản" }).click();
  await expect(page.getByRole("dialog").getByText("Chọn ngân hàng", { exact: true })).toBeVisible();
});

test("OWNER: services of one room open with the current choice", async ({ page }) => {
  await loginAs(page, "OWNER");
  await page.goto("/dashboard/rooms?status=occupied");
  const href = await page.locator('main a[href^="/dashboard/rooms/"]').first().getAttribute("href");
  await page.goto(href!);
  await page.getByRole("button", { name: /^Sửa dịch vụ phòng/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox", { checked: true }).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Lưu dịch vụ" }).click();
  await expect(page.getByText(DEMO_REFUSAL).last()).toBeVisible();
});
