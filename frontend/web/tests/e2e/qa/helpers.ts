import { expect, type Page } from "@playwright/test";

export type DemoRole = "OWNER" | "MANAGER" | "TENANT" | "SUPER_ADMIN";
const ROLE_BUTTON: Record<DemoRole, RegExp> = {
  OWNER: /^Chủ nhà/,
  MANAGER: /^Quản lý/,
  TENANT: /^Người thuê/,
  SUPER_ADMIN: /^Quản trị nền tảng/,
};
const HOME: Record<DemoRole, RegExp> = {
  OWNER: /\/dashboard$/,
  MANAGER: /\/dashboard$/,
  TENANT: /\/portal$/,
  SUPER_ADMIN: /\/admin$/,
};

/** Sign in through the real demo role picker on /login. */
export async function loginAs(page: Page, role: DemoRole) {
  await page.goto("/login");
  await page.getByRole("button", { name: ROLE_BUTTON[role] }).click();
  await expect(page).toHaveURL(HOME[role]);
}

/** Collect console errors + uncaught page errors for the whole test. */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

/** Page rendered real content — not the route error boundary or 404. */
export async function expectHealthyPage(page: Page) {
  // Next 16 keeps recently visited routes mounted but hidden (<Activity>), so only the visible page counts
  // generous timeout: the full suite runs 8 workers against one local server
  await expect(page.locator("main h1").filter({ visible: true }).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Đã có lỗi xảy ra|Không tải được dữ liệu|This page could not be found/).filter({ visible: true })).toHaveCount(0);
}

/** Opens the phone "Thêm" sheet. On desktop the sidebar already lists every section, so there is nothing to open. */
export async function openMoreMenu(page: Page) {
  const more = page.getByRole("button", { name: /^(Thêm|Mở menu)$/ }).filter({ visible: true });
  if (await more.count()) await more.first().click();
}

/** Click a section in the app navigation: primary links directly, the rest through "Thêm". */
export async function clickNav(page: Page, label: string) {
  // the "Thêm" sheet of the previous step may still be sliding out, with its links in it
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const direct = page.getByRole("navigation").getByRole("link", { name: label, exact: true }).filter({ visible: true });
  if (await direct.count()) {
    await direct.first().click();
    return;
  }
  await openMoreMenu(page);
  await page
    .getByRole("menuitem", { name: label, exact: true })
    .or(page.getByRole("dialog").getByRole("link", { name: label, exact: true }))
    .first()
    .click();
}

export const DEMO_REFUSAL = /Bản demo chỉ để xem/;

export async function noHorizontalOverflow(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll, `horizontal overflow: scrollWidth ${scroll} > ${client}`).toBeLessThanOrEqual(client + 1);
}
