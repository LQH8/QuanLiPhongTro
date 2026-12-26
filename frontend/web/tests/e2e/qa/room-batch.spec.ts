import { expect, test } from "@playwright/test";
import { loginAs, noHorizontalOverflow, trackErrors } from "./helpers";

/**
 * Thêm phòng › Tạo nhiều phòng (wizard 3 bước) + Thiết bị bàn giao on the room page. Runs against the demo build:
 * the preview, duplicate and quota checks are live, saving is refused with the demo notice (data is read-only).
 */
const DEMO_REFUSAL = /Bản demo chỉ để xem/;

test.describe("Create many rooms", () => {
  test("pattern preview, duplicate warning, per-room edits, services + equipment, demo refusal", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/rooms");
    await page.getByRole("button", { name: "Thêm phòng" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Tạo nhiều phòng" }).click();

    // step 1 — the first two floors × 3 rooms, pattern {tầng}{số} padded → 101…103, 201…203
    const floorButtons = dialog.getByRole("group", { name: /^Tầng/ }).getByRole("button", { pressed: true });
    await expect(floorButtons.first()).toBeVisible();
    const pressed = await floorButtons.count();
    for (let i = pressed - 1; i >= 2; i--) await floorButtons.nth(i).click();
    await dialog.getByLabel("Số phòng mỗi tầng").fill("3");
    await dialog.getByRole("button", { name: /^\{tầng\}\{số\}/ }).click();
    const list = dialog.getByRole("list", { name: "Danh sách phòng sẽ tạo" });
    await expect(list.getByRole("listitem")).toHaveCount(Math.min(pressed, 2) * 3);
    await expect(dialog.getByText(/Sẽ tạo \d+ phòng/)).toBeVisible();

    // rename one row to a duplicate of another → warning + next blocked; fixing it unblocks
    const first = list.getByRole("textbox").first();
    const second = list.getByRole("textbox").nth(1);
    const original = await second.inputValue();
    await second.fill(await first.inputValue());
    await expect(dialog.getByText("Trùng mã trong danh sách").first()).toBeVisible();
    await expect(dialog.getByRole("button", { name: /^Tiếp/ })).toBeDisabled();
    await second.fill(original);
    await expect(dialog.getByText("Trùng mã trong danh sách")).toHaveCount(0);

    // remove one room, restore it
    await list.getByRole("button", { name: /^Bỏ phòng/ }).first().click();
    await dialog.getByRole("button", { name: /Thêm lại 1 phòng/ }).click();

    // step 2 — shared price, one corner room priced on its own
    await dialog.getByRole("button", { name: /^Tiếp: Thông tin chung/ }).click();
    await dialog.getByLabel("Giá thuê (đ/tháng)").fill("3200000");
    await dialog.getByLabel(/^Giá thuê phòng /).first().fill("3600000");
    await expect(dialog.getByText("1 phòng có giá riêng")).toBeVisible();

    // step 3 — equipment preset + custom room set
    await dialog.getByRole("button", { name: /^Tiếp: Dịch vụ/ }).click();
    const common = dialog.getByRole("group", { name: "Chọn nhanh bộ thiết bị chung" });
    await common.getByRole("button", { name: "Máy lạnh" }).click();
    await common.getByRole("button", { name: "Giường" }).click();
    await expect(dialog.getByText("2 thiết bị").first()).toBeVisible();
    await dialog.getByRole("button", { name: "Tùy chỉnh" }).first().click();
    await expect(dialog.getByText("Riêng · 2 thiết bị")).toBeVisible();

    const submit = dialog.getByRole("button", { name: /^Tạo ([2-9]|\d{2,}) phòng$/ });
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByText(DEMO_REFUSAL)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("single room form shows the services and equipment pickers", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/rooms");
    await page.getByRole("button", { name: "Thêm phòng" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Dịch vụ hằng tháng" })).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Thiết bị bàn giao" })).toBeVisible();
    await dialog.getByRole("group", { name: "Chọn nhanh thiết bị bàn giao" }).getByRole("button", { name: "Tủ lạnh" }).click();
    await expect(dialog.getByLabel("Tên thiết bị 1")).toHaveValue("Tủ lạnh");
  });

  test("phone 390px: wizard fits without horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/rooms");
    await page.getByRole("button", { name: "Thêm phòng" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Tạo nhiều phòng" }).click();
    await expect(dialog.getByRole("list", { name: "Danh sách phòng sẽ tạo" })).toBeVisible();
    await noHorizontalOverflow(page);
    const box = await dialog.boundingBox();
    expect(box && box.width <= 390).toBe(true);
  });
});

test.describe("Room equipment", () => {
  test("room page shows the handover equipment card", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/rooms");
    await page.locator("main a[href^='/dashboard/rooms/']").first().click();
    await expect(page).toHaveURL(/\/dashboard\/rooms\/[0-9a-f-]{36}$/);
    const card = page.locator("#thiet-bi");
    await expect(card.getByRole("heading", { name: "Thiết bị bàn giao" })).toBeVisible();
    await card.getByRole("button", { name: "Thêm thiết bị" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Tên thiết bị").fill("Máy lạnh");
    await dialog.getByRole("button", { name: "Thêm thiết bị" }).click();
    await expect(page.getByText(DEMO_REFUSAL)).toBeVisible();
    expect(errors).toEqual([]);
  });
});
