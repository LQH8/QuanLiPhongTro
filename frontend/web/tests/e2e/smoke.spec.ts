import { expect, test } from "@playwright/test";

test("landing page shows the product and pricing", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Quản lý nhà trọ");
  await expect(page.locator("#bang-gia")).toContainText("Chuyên nghiệp");
});

test("protected areas redirect anonymous visitors to login", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});

test("owner demo: dashboard → invoice detail with VietQR", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /Chủ nhà/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("Dữ liệu mẫu", { exact: false }).first()).toBeVisible();
  await page.goto("/dashboard/invoices?tab=unpaid");
  await page.getByRole("link", { name: /^Hóa đơn HD/ }).first().click();
  await expect(page.getByRole("img", { name: /Mã VietQR/ })).toBeVisible();
});

test("demo refuses writes honestly", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /Chủ nhà/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/); // wait for the login action to set the session cookie
  await page.goto("/dashboard/properties");
  await page.getByRole("button", { name: "Thêm khu trọ" }).first().click();
  await page.getByLabel("Tên khu trọ").fill("Khu thử nghiệm");
  await page.getByLabel("Địa chỉ").fill("1 Đường A");
  await page.getByRole("button", { name: "Lưu khu trọ" }).click();
  await expect(page.getByText(/Bản demo chỉ để xem/)).toBeVisible();
});

test("tenant demo sees only the portal", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /Người thuê/ }).click();
  await expect(page).toHaveURL(/\/portal$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/portal$/);
});
