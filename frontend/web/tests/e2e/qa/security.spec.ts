import { expect, test } from "@playwright/test";
import { loginAs, openMoreMenu } from "./helpers";

test.describe("Security & access control", () => {
  test("anonymous users are sent to login from every protected area", async ({ page }) => {
    for (const path of ["/dashboard", "/dashboard/invoices", "/portal", "/admin"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test("roles cannot enter other areas", async ({ page }) => {
    await loginAs(page, "TENANT");
    for (const path of ["/dashboard", "/dashboard/invoices", "/admin"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/portal$/);
    }
    await loginAs(page, "OWNER");
    for (const path of ["/admin", "/admin/verifications"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/dashboard$/);
    }
  });

  test("MANAGER cannot manage employees, subscription or settings", async ({ page }) => {
    await loginAs(page, "MANAGER");
    await openMoreMenu(page);
    for (const label of ["Nhân viên", "Gói dịch vụ", "Cài đặt"]) {
      await expect(page.getByRole("navigation").getByRole("link", { name: label, exact: true })).toHaveCount(0);
      await expect(page.getByRole("menuitem", { name: label, exact: true })).toHaveCount(0);
      await expect(page.getByRole("dialog").getByRole("link", { name: label, exact: true })).toHaveCount(0);
    }
    await page.keyboard.press("Escape");
    for (const path of ["/dashboard/employees", "/dashboard/subscription", "/dashboard/settings"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/dashboard\?forbidden=1$/);
    }
  });

  test("tenant cannot open another tenant's invoice (IDOR)", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/dashboard/invoices");
    // content streams in (PPR) — wait for the list before reading it
    await expect(page.locator("main a[href^='/dashboard/invoices/']").filter({ visible: true }).first()).toBeVisible();
    const ownerRows = await page.locator("main a[href^='/dashboard/invoices/']").evaluateAll((as) =>
      as.map((a) => [(a.getAttribute("href") ?? "").split("/").pop() ?? "", (a.textContent ?? "").trim()] as [string, string]),
    );
    const ownerIds = ownerRows.map(([id]) => id);
    await loginAs(page, "TENANT");
    await page.goto("/portal/invoices");
    await expect(page.locator("main a[href^='/portal/invoices/']").filter({ visible: true }).first()).toBeVisible();
    const mine = new Set(
      await page.locator("main a[href^='/portal/invoices/']").evaluateAll((as) => as.map((a) => (a.getAttribute("href") ?? "").split("/").pop() ?? "")),
    );
    const foreign = ownerIds.find((id) => id && !mine.has(id));
    expect(foreign, "need a foreign invoice id").toBeTruthy();
    // With Cache Components the shell streams first, so the HTTP status stays 200 (documented Next.js behaviour,
    // see QA_REPORT BUG-003). What matters: the 404 UI renders, the page is noindex, and NO foreign data is sent.
    const ownerRow = ownerRows.find(([id]) => id === foreign);
    const res = await page.goto(`/portal/invoices/${foreign}`);
    const html = (await res?.text()) ?? "";
    await expect(page.getByText("Không tìm thấy trang")).toBeVisible();
    expect(html).toContain('name="robots" content="noindex"');
    expect(html, "foreign invoice number leaked").not.toContain(ownerRow?.[1] ?? "__none__");
  });

  test("webhook and cron reject unauthenticated calls", async ({ request }) => {
    const hook = await request.post("/api/webhooks/sepay", { data: { id: 1, transferType: "in", transferAmount: 1000 } });
    expect([401, 503]).toContain(hook.status());
    const forged = await request.post("/api/webhooks/sepay", { data: {}, headers: { Authorization: "Apikey wrong" } });
    expect([401, 503]).toContain(forged.status());
    const cron = await request.get("/api/cron/mark-overdue");
    expect([401, 503]).toContain(cron.status());
  });

  test("pages do not leak secrets or CCCD hashes in HTML / RSC payload", async ({ page }) => {
    await loginAs(page, "OWNER");
    for (const path of ["/dashboard/tenants", "/dashboard/invoices", "/dashboard/rooms"]) {
      const res = await page.goto(path);
      const html = (await res?.text()) ?? "";
      expect(html).not.toMatch(/sb_secret_|service_role|SUPABASE_SECRET_KEY|ID_NUMBER_HMAC_KEY|SEPAY_WEBHOOK_API_KEY/);
      expect(html, `${path} exposes id_number_hash`).not.toContain("id_number_hash");
    }
  });
});
