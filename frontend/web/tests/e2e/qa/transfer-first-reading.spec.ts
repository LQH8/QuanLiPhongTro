import { expect, test, type Page } from "@playwright/test";
import { expectHealthyPage, trackErrors, type DemoRole } from "./helpers";

/** Demo build: read-only, so these check the forms; real writes are covered by db:validate and unit tests. */
async function asRole(page: Page, role: DemoRole) {
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await page.context().addCookies([{ name: "sh_demo_role", value: role, url: baseURL }]);
}

test("room change: picking a room fills its rent; an empty form is refused before sending", async ({ page }) => {
  const errors = trackErrors(page);
  await asRole(page, "OWNER");
  await page.goto("/dashboard/contracts");
  await page.getByRole("button", { name: /^Chuyển phòng/ }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog", { name: /Chuyển phòng/ });
  await expect(dialog.getByLabel(/Phòng chuyển đến/)).toBeVisible();
  await dialog.getByRole("button", { name: "Chuyển phòng" }).click();
  await expect(dialog.getByText("Chọn phòng chuyển đến")).toBeVisible();
  await dialog.getByLabel(/Phòng chuyển đến/).selectOption({ index: 1 });
  await expect(dialog.getByLabel(/Tiền thuê/)).not.toHaveValue("");
  await dialog.getByRole("button", { name: "Chuyển phòng" }).click();
  await expect(page.getByText(/Bản demo chỉ để xem/).first()).toBeVisible();
  await expectHealthyPage(page);
  expect(errors).toEqual([]);
});

test("renters never see the room change button", async ({ page }) => {
  await asRole(page, "TENANT");
  await page.goto("/portal/contract");
  await expectHealthyPage(page);
  await expect(page.getByRole("button", { name: /^Chuyển phòng/ })).toHaveCount(0);
});

test("an unknown personal invitation link does not leak or break", async ({ page }) => {
  await page.goto("/invitations?invite=55555555-5555-4555-8555-555555555555");
  await expectHealthyPage(page);
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true }).first()).toBeVisible();
});
