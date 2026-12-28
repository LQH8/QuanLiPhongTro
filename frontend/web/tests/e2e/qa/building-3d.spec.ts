import { expect, test } from "@playwright/test";
import { loginAs, noHorizontalOverflow, trackErrors } from "./helpers";

/**
 * Phòng › 3D: the fourth view of the rooms page. WebGL may be missing in a headless browser, so the test accepts
 * either the canvas (then drives the room list → drawer → keyboard path) or the honest fallback card.
 */
test.describe("Rooms 3D view", () => {
  test("switch to 3D, pick a room from the list, read its drawer", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/rooms");
    const views = page.getByRole("group", { name: "Cách xem" });
    for (const label of ["Sơ đồ", "Lưới", "Bảng", "3D"]) await expect(views.getByRole("link", { name: label })).toBeVisible();
    await views.getByRole("link", { name: "3D" }).click();
    await expect(page).toHaveURL(/view=3d/);

    const stage = page.getByTestId("building-3d");
    const fallback = page.getByText("Trình duyệt này chưa hiển thị được mô hình 3D");
    await expect(stage.or(fallback)).toBeVisible({ timeout: 30_000 });
    if (await fallback.isVisible()) {
      await expect(page.getByRole("link", { name: "Mở Sơ đồ phòng" })).toBeVisible();
      return;
    }
    await expect(stage.locator("canvas")).toBeVisible();
    // street (KayKit) toggle: on by default, remembered across reloads, D shortcut
    const street = stage.getByRole("button", { name: "Đường phố" });
    await expect(street).toHaveAttribute("aria-pressed", "true");
    await street.click();
    await expect(street).toHaveAttribute("aria-pressed", "false");
    await page.reload();
    await expect(stage.getByRole("button", { name: "Đường phố" })).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("d");
    await expect(stage.getByRole("button", { name: "Đường phố" })).toHaveAttribute("aria-pressed", "true");
    // lens + legend: text, colour and icon for every state
    await expect(stage.getByRole("group", { name: "Lớp dữ liệu" })).toBeVisible();
    await expect(stage.getByText("Đang thuê", { exact: true }).first()).toBeVisible();
    await stage.getByRole("button", { name: "Thanh toán", exact: true }).click();
    await expect(stage.getByText("Quá hạn", { exact: true }).first()).toBeVisible();
    await stage.getByRole("button", { name: "Điện nước", exact: true }).click();
    await expect(stage.getByText("Tăng bất thường", { exact: true }).first()).toBeVisible();
    await expect(stage.getByText("Bình thường", { exact: true }).first()).toBeVisible();

    // accessible path: room list → drawer
    await stage.getByRole("button", { name: /Danh sách phòng/ }).click();
    const list = stage.getByRole("region", { name: "Danh sách phòng" });
    await expect(list).toBeVisible();
    // the Điện nước lens is still on: the accessible list names each room's utility state too
    await expect(list.getByRole("button", { name: /điện nước: / }).first()).toBeVisible();
    await list.getByRole("button").filter({ hasText: /\d/ }).first().click();
    const drawer = stage.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("link", { name: /Xem chi tiết/ })).toHaveAttribute("href", /\/dashboard\/rooms\//);
    await expect(drawer.getByText("Hóa đơn gần nhất")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    // in the demo khu (3 tòa) the campus view comes first; Esc from a focused tòa goes back to it
    if ((await stage.getAttribute("data-scale")) === "large") {
      await expect(stage.getByRole("button", { name: "Quay lại toàn khu" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(stage.getByRole("button", { name: "Quay lại toàn khu" })).toBeHidden();
    }
    expect(errors).toEqual([]);
  });

  test("one tòa: floor buttons and keyboard shortcuts", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/rooms");
    const building = await page.locator('select[name="building"] option', { hasText: "Linh Trung" }).first().getAttribute("value");
    await page.goto(`/dashboard/rooms?view=3d&building=${building}`);
    const stage = page.getByTestId("building-3d");
    const fallback = page.getByText("Trình duyệt này chưa hiển thị được mô hình 3D");
    await expect(stage.or(fallback)).toBeVisible({ timeout: 30_000 });
    test.skip(await fallback.isVisible(), "no WebGL in this browser");
    await expect(stage).toHaveAttribute("data-scale", "medium");
    const floors = stage.getByRole("group", { name: "Chọn tầng" });
    await expect(floors.getByRole("button", { name: "Tất cả" })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("2");
    await expect(floors.getByRole("button", { name: "T2" })).toHaveAttribute("aria-pressed", "true");
    // the chosen floor is open from above: say what the figures mean and that nothing was entered (the sample data has no equipment)
    const note = stage.getByText(/Mỗi hình người là một người đang ở/);
    await expect(note).toBeVisible();
    await expect(note).toContainText("Chưa nhập thiết bị");
    await page.keyboard.press("0");
    await expect(note).toBeHidden();
    await expect(floors.getByRole("button", { name: "Tất cả" })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("x");
    await expect(stage.getByRole("button", { name: /Tách tầng/ })).toHaveAttribute("aria-pressed", "true");
  });

  test("fits a 360 px phone without horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/rooms?view=3d");
    await expect(page.getByTestId("building-3d").or(page.getByText("Trình duyệt này chưa hiển thị được mô hình 3D"))).toBeVisible({ timeout: 30_000 });
    await noHorizontalOverflow(page);
  });
});
