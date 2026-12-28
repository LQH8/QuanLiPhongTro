import { expect, test } from "@playwright/test";
import { expectHealthyPage, loginAs, noHorizontalOverflow, trackErrors } from "./helpers";

// 1×1 PNG — the browser re-encodes it before it would be sent
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("renter: a notification opens the page it talks about", async ({ page }) => {
  await loginAs(page, "TENANT");
  await page.goto("/portal/notifications");
  await page.locator('main li a[href^="/portal/invoices/"]').first().click();
  await expect(page).toHaveURL(/\/portal\/invoices\/[0-9a-f-]{36}$/);
  await expectHealthyPage(page);
});

test("renter: the bell leads to the same page", async ({ page }) => {
  await loginAs(page, "TENANT");
  await page.getByRole("button", { name: /Thông báo/ }).filter({ visible: true }).first().click();
  await page.locator('[role="dialog"] a[href^="/portal/invoices/"]').first().click();
  await expect(page).toHaveURL(/\/portal\/invoices\/[0-9a-f-]{36}$/);
});

test("renter: up to three photos can be added to a repair request, and taken out again", async ({ page }) => {
  const errors = trackErrors(page);
  await loginAs(page, "TENANT");
  await page.goto("/portal/maintenance");
  await page.getByRole("button", { name: "Gửi yêu cầu sửa chữa" }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog");
  const file = (n: number) => ({ name: `${n}.png`, mimeType: "image/png", buffer: PNG });
  await dialog.locator('input[type="file"]').setInputFiles([file(1), file(2), file(3), file(4)]);
  await expect(dialog.getByRole("img", { name: /sẽ gửi/ })).toHaveCount(3);
  await expect(dialog.getByText("Chỉ gửi được 3 ảnh.")).toBeVisible();
  await dialog.getByRole("button", { name: "Bỏ ảnh 1" }).click();
  await expect(dialog.getByRole("img", { name: /sẽ gửi/ })).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("renter: an unknown contract id falls back to their own contract", async ({ page }) => {
  await loginAs(page, "TENANT");
  await page.goto("/portal/contract?c=00000000-0000-4000-8000-000000000000");
  await expectHealthyPage(page);
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toContainText("Hợp đồng");
});

test("room QR page sends a new renter to the renter sign-up", async ({ page }) => {
  await page.goto("/r/abcdefghijklmnop1234");
  await expect(page.locator('a[href="/register?as=TENANT&next=/invitations"]')).toBeVisible();
});

for (const width of [390, 360]) {
  test(`meter stickers and renter pages fit a ${width}px phone`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await loginAs(page, "OWNER");
    await page.goto("/print/meter-stickers");
    await noHorizontalOverflow(page);
    await page.goto("/login");
    await loginAs(page, "TENANT");
    for (const path of ["/portal/room", "/portal/contract", "/portal/maintenance", "/portal/notifications"]) {
      await page.goto(path);
      await noHorizontalOverflow(page);
    }
  });
}
