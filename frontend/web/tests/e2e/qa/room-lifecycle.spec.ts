import { expect, test } from "@playwright/test";
import { DEMO_REFUSAL, loginAs, trackErrors } from "./helpers";

/**
 * Phòng › Xóa / Ngừng sử dụng (20261225000100). Demo build: the dialog reads the room's history live, every write is
 * refused with the demo notice (sample data stays untouched).
 */
async function openRoom(page: import("@playwright/test").Page, status: "vacant" | "occupied") {
  await page.goto(`/dashboard/rooms?status=${status}&view=list`);
  await page.locator("main a[href^='/dashboard/rooms/']").first().click();
  await page.waitForURL(/\/dashboard\/rooms\/[0-9a-f-]{36}$/);
}

test.describe("Room delete / archive", () => {
  test("a never-used room offers delete or archive; the demo refuses the write", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await openRoom(page, "vacant");
    await page.getByRole("button", { name: "Xóa / ngừng sử dụng" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("có thể xóa hẳn")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Ngừng sử dụng" })).toBeVisible();
    await dialog.getByRole("button", { name: /^Xóa phòng / }).click();
    await expect(page.getByText(DEMO_REFUSAL).first()).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard\/rooms\/[0-9a-f-]{36}$/); // nothing deleted → still on the room
    expect(errors).toEqual([]);
  });

  test("a rented room can be neither deleted nor archived", async ({ page }) => {
    await loginAs(page, "OWNER");
    await openRoom(page, "occupied");
    await page.getByRole("button", { name: "Xóa / ngừng sử dụng" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(/Kết thúc hợp đồng trước/)).toBeVisible();
    await expect(dialog.getByRole("button", { name: /^Xóa phòng / })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Đã hiểu" }).click();
    await expect(dialog).toBeHidden();
  });

  test("the archived list has its own empty state", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/rooms?status=archived");
    await expect(page.getByText("Không có phòng ngừng sử dụng")).toBeVisible();
    await expect(page.getByRole("group", { name: "Cách xem" })).toHaveCount(0);
  });

  test("MANAGER (room.manage) gets the same button", async ({ page }) => {
    await loginAs(page, "MANAGER");
    await openRoom(page, "vacant");
    await expect(page.getByRole("button", { name: "Xóa / ngừng sử dụng" })).toBeVisible();
  });
});
