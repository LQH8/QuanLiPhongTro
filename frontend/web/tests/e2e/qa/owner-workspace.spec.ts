import { expect, test } from "@playwright/test";
import { DEMO_REFUSAL, expectHealthyPage, loginAs } from "./helpers";

/**
 * Owner workspace fixes: overview "Chưa đóng tiền" actions (Nhắc → clipboard, Thu tiền → cash dialog),
 * room summary on phones, single "Trợ lý AI" entry, and the utilities spreadsheet (default table mode,
 * Enter → next room, "Chỉ hiện phòng chưa ghi").
 */

/** Billing period after the current one (Asia/Ho_Chi_Minh), YYYY-MM-01. */
function nextPeriod() {
  const vn = new Date(Date.now() + 7 * 3600_000);
  const y = vn.getUTCFullYear();
  const m = vn.getUTCMonth() + 1;
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

test.describe("owner overview", () => {
  test("Nhắc copies a ready-made reminder to the clipboard", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "clipboard permissions are Chromium-only in Playwright");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await loginAs(page, "OWNER");
    const remind = page.getByRole("button", { name: /^Nhắc tiền: sao chép tin nhắn cho / }).first();
    await expect(remind).toBeVisible();
    await remind.click();
    await expect(page.getByText("Đã sao chép tin nhắn nhắc tiền — dán vào Zalo")).toBeVisible();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toMatch(/^Chào anh\/chị .+,\r?\n/); // the OS clipboard may turn \n into \r\n
    expect(text).toMatch(/Phòng \S+ còn [\d.]+\s?₫/);
    expect(text).toMatch(/hạn đóng \d{2}\/\d{2}\/\d{4}/);
    expect(text).toMatch(/Nội dung chuyển khoản: \S+/);
  });

  test("Thu tiền opens the cash-payment dialog in place (demo refuses the write)", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.getByRole("button", { name: /^Thu tiền phòng / }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: /^Thu tiền mặt · phòng / })).toBeVisible();
    await expect(dialog.getByLabel(/Số tiền/)).not.toHaveValue("");
    await dialog.getByRole("button", { name: "Xác nhận đã thu" }).click();
    await expect(page.getByText(DEMO_REFUSAL).first()).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("phones get one room summary card instead of the full map", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await loginAs(page, "OWNER");
    const summary = page.getByRole("list", { name: "Số phòng theo trạng thái" });
    await expect(summary).toBeVisible();
    for (const label of ["Trống", "Đang thuê", "Đã cọc", "Bảo trì"]) await expect(summary.getByText(label, { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Xem sơ đồ phòng/ })).toHaveAttribute("href", "/dashboard/rooms");
    await expect(page.locator("[data-room-map]").filter({ visible: true })).toHaveCount(0);
  });

  test("the sidebar lists Trợ lý AI exactly once", async ({ page, isMobile }) => {
    test.skip(isMobile, "desktop sidebar");
    await loginAs(page, "OWNER");
    await expect(page.getByRole("link", { name: "Trợ lý AI" }).filter({ visible: true })).toHaveCount(1);
  });
});

test.describe("utilities spreadsheet", () => {
  test("table mode is the default, with a toggle back to cards", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/utilities");
    await expectHealthyPage(page);
    const views = page.getByRole("group", { name: "Cách xem" });
    await expect(views.getByRole("link", { name: "Bảng" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("table")).toBeVisible();
    await views.getByRole("link", { name: "Thẻ" }).click();
    await expect(page).toHaveURL(/view=cards/);
    await expect(views.getByRole("link", { name: "Thẻ" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("table")).toHaveCount(0);
  });

  test("Enter moves to the next room's input; a reading below the old one is flagged inline", async ({ page }) => {
    await loginAs(page, "OWNER");
    // demo data records every meter of the current month → use next month: every room has inputs, old = this month's reading
    await page.goto(`/dashboard/utilities?period=${nextPeriod()}&type=electricity`);
    const inputs = page.locator('table input[data-col="electricity"]');
    await expect(inputs.nth(1)).toBeVisible();
    const first = inputs.first();
    await first.click();
    const old = Number((await first.getAttribute("placeholder"))?.replace(/\D/g, "") || 0);
    if (old > 0) {
      await first.fill("0");
      await expect(page.getByText(/^Nhỏ hơn số cũ/).first()).toBeVisible();
    }
    await first.press("Enter");
    await expect(inputs.nth(1)).toBeFocused();
    await inputs.nth(1).press("Shift+Enter");
    await expect(first).toBeFocused();
    await first.fill("");
  });

  test("Chỉ hiện phòng chưa ghi switch filters the rows", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/utilities");
    const toggle = page.getByRole("switch", { name: /Chỉ hiện phòng chưa ghi/ });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await expect(page).toHaveURL(/pending=1/);
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    // every row left still has something to record
    await expect(page.getByRole("table").getByText("Đã xác nhận", { exact: true })).toHaveCount(0);
    await toggle.click();
    await expect(page).not.toHaveURL(/pending=1/);
  });

  test("building and floor filters sit next to the period filter", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/utilities");
    const filters = page.getByRole("search");
    await expect(filters.getByRole("combobox", { name: "Tòa nhà" })).toBeVisible();
    await expect(filters.getByRole("combobox", { name: "Tầng" })).toBeVisible();
  });
});
