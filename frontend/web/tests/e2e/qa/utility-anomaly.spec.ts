import { expect, test } from "@playwright/test";
import { loginAs, trackErrors } from "./helpers";

/**
 * Điện nước bất thường: each meter is compared with its usual level. The demo data is never edited for this, so the
 * test checks the controls and their wiring, not a particular count.
 */
test.describe("Utility anomaly alerts", () => {
  test("dashboard has the anomaly job and it opens the filtered Điện nước page", async ({ page }) => {
    const errors = trackErrors(page);
    await loginAs(page, "OWNER");
    await page.goto("/dashboard");
    const job = page.getByRole("link", { name: /đồng hồ dùng bất thường|Chưa thấy đồng hồ bất thường/ });
    await expect(job).toBeVisible();
    await expect(job).toHaveAttribute("href", "/dashboard/utilities?anomaly=1");
    await job.click();
    await expect(page).toHaveURL(/\/dashboard\/utilities\?anomaly=1/);
    const toggle = page.getByRole("switch", { name: /Chỉ hiện đồng hồ bất thường/ });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(page).not.toHaveURL(/anomaly=1/);
    await expect(page.getByRole("switch", { name: /Chỉ hiện đồng hồ bất thường/ })).toHaveAttribute("aria-checked", "false");
    expect(errors).toEqual([]);
  });
});
