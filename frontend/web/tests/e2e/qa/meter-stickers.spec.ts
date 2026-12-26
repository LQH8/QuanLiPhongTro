import { expect, test } from "@playwright/test";
import { loginAs, trackErrors } from "./helpers";

/**
 * Tem QR đồng hồ: the Điện nước page links to an A4 sticker sheet, and a sticker URL opens the scan dialog with that
 * room and meter preselected. Demo never calls the AI, so this checks the wiring, not OCR accuracy.
 */
test.describe("Meter QR stickers", () => {
  test("Điện nước links to the sticker sheet and it renders one QR per room × meter", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/utilities");
    const link = page.getByRole("link", { name: /In tem QR/ });
    await expect(link).toHaveAttribute("href", /^\/print\/meter-stickers/);
    await link.click();
    await expect(page).toHaveURL(/\/print\/meter-stickers/);
    await expect(page.getByRole("heading", { name: "Tem QR đồng hồ điện nước" })).toBeVisible();
    const stickers = page.getByRole("list", { name: "Tem QR đồng hồ" }).getByRole("listitem");
    const count = await stickers.count();
    expect(count).toBeGreaterThan(0);
    expect(count % 2).toBe(0); // electricity + water for every room
    await expect(page.getByRole("img", { name: /Mã QR ghi số điện phòng/ }).first()).toBeVisible();
    await expect(page.getByRole("img", { name: /Mã QR ghi số nước phòng/ }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a sticker link opens the scan dialog on that room and meter", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/utilities");
    await page.getByRole("button", { name: "Chụp đồng hồ" }).click();
    const dialog = page.getByRole("dialog", { name: "Chụp đồng hồ" });
    const roomSelect = dialog.getByRole("combobox", { name: "Phòng" });
    const options = roomSelect.locator("option");
    const target = (await options.count()) > 1 ? options.nth(1) : options.first();
    const roomId = await target.getAttribute("value");
    const roomLabel = (await target.textContent())?.trim();
    expect(roomId).toBeTruthy();

    await page.goto(`/dashboard/utilities?scan=${roomId}&meter=water`);
    const opened = page.getByRole("dialog", { name: "Chụp đồng hồ" });
    await expect(opened).toBeVisible();
    await expect(opened.getByRole("combobox", { name: "Phòng" })).toHaveValue(roomId!);
    await expect(opened.getByRole("combobox", { name: "Phòng" }).locator("option:checked")).toHaveText(roomLabel!);
    await expect(opened.getByRole("group", { name: "Loại đồng hồ" }).getByRole("button", { name: /Nước/ })).toHaveAttribute("aria-pressed", "true");
    expect(errors).toEqual([]);
  });

  test("a sticker for a room the owner does not have does not open the dialog", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/utilities?scan=00000000-0000-4000-8000-000000000000&meter=electricity");
    await expect(page.getByRole("heading", { name: /Điện nước/ }).first()).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Chụp đồng hồ" })).toHaveCount(0);
  });
});
