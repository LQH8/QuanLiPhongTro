import { expect, test } from "@playwright/test";
import { loginAs, trackErrors } from "./helpers";

/** Costs + profit, room photos and one-off charges on the demo: the screens work, and nothing is written. */
test.describe("Costs, room photos, extra charges", () => {
  test("owner sees profit; the cost form checks its fields and demo refuses to save", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/reports");
    await expect(page.getByRole("heading", { name: /^Lãi \/ lỗ trong/ })).toBeVisible();
    await page.getByRole("button", { name: "Ghi chi phí" }).click();
    const dialog = page.getByRole("dialog", { name: "Ghi chi phí" });
    await dialog.getByRole("button", { name: "Ghi chi phí" }).click();
    await expect(dialog.getByText("Số tiền phải là số")).toBeVisible();
    await dialog.getByLabel(/^Số tiền/).fill("500000");
    await dialog.getByRole("button", { name: "Ghi chi phí" }).click();
    await expect(page.getByText(/Bản demo chỉ để xem/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("staff cannot open the report", async ({ page }) => {
    // STAFF is not on the /login picker: sign in as the owner, then switch the demo cookie
    await loginAs(page, "OWNER");
    const cookie = (await page.context().cookies()).find((c) => c.name === "sh_demo_role")!;
    await page.context().addCookies([{ ...cookie, value: "STAFF" }]);
    await page.goto("/dashboard/reports");
    await expect(page).toHaveURL(/forbidden=1/);
  });

  test("owner opens the photo dialog of a vacant room", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/vacancy");
    await page.locator("summary", { hasText: "Ảnh phòng trống" }).first().click();
    await page.getByRole("button", { name: /^Ảnh phòng .*chưa có ảnh/ }).first().click();
    const dialog = page.getByRole("dialog", { name: /^Ảnh phòng/ });
    await expect(dialog.getByText("Chọn ảnh (0/6)")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("the move-out dialog opens from the contract list", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/contracts?status=active");
    await page.getByRole("button", { name: "Trả phòng", exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: /^Trả phòng/ });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Đóng" }).click();
    await expect(dialog).toBeHidden();
  });
});
