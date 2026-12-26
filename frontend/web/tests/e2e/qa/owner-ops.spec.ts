import { expect, test, type Page } from "@playwright/test";
import { expectHealthyPage, trackErrors, type DemoRole } from "./helpers";

/**
 * Owner operations in demo mode: manual SePay matching, contract renewal, employee lock, first-run setup steps 3–4,
 * report range + CSV export. Writes go through the real server actions and get the honest DEMO_READ_ONLY answer.
 * Desktop only (flows); the phone layout is covered by the responsive suite.
 */
test.skip(({ isMobile }) => isMobile, "flow tests run on desktop");

const DEMO_TOAST = /Bản demo chỉ để xem/;

async function asRole(page: Page, role: DemoRole) {
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await page.context().addCookies([{ name: "sh_demo_role", value: role, url: baseURL }]);
}

test("payments: queue lists unmatched transfers; match dialog suggests the invoice", async ({ page }) => {
  const errors = trackErrors(page);
  await asRole(page, "OWNER");
  await page.goto("/dashboard/payments");
  await expectHealthyPage(page);
  const queue = page.getByRole("list", { name: "Giao dịch cần ghép tay" });
  await expect(queue.getByRole("listitem")).toHaveCount(3);

  await queue.getByRole("button", { name: /^Ghép hóa đơn cho giao dịch/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "Ghép giao dịch vào hóa đơn" });
  await expect(dialog).toBeVisible();
  // the first demo transfer is exactly an open invoice's outstanding amount → pre-selected with a preview
  await expect(dialog.getByRole("radio", { checked: true })).toHaveCount(1);
  await expect(dialog.getByText(/Ghi nhận/)).toBeVisible();
  await dialog.getByRole("button", { name: /Xác nhận ghép/ }).click();
  await expect(page.getByText(DEMO_TOAST).first()).toBeVisible();
  await expect(dialog).toBeVisible();
  expect(errors).toEqual([]);
});

test("payments: search narrows the invoices and dismiss needs a reason", async ({ page }) => {
  await asRole(page, "OWNER");
  await page.goto("/dashboard/payments");
  const queue = page.getByRole("list", { name: "Giao dịch cần ghép tay" });
  await queue.getByRole("button", { name: /^Ghép hóa đơn cho giao dịch/ }).nth(1).click();
  const dialog = page.getByRole("dialog", { name: "Ghép giao dịch vào hóa đơn" });
  await dialog.getByLabel("Chọn hóa đơn còn nợ").fill("khong-co-phong-nay");
  await expect(dialog.getByText("Không tìm thấy hóa đơn phù hợp.")).toBeVisible();
  await page.keyboard.press("Escape");

  await queue.getByRole("button", { name: /^Bỏ qua giao dịch/ }).first().click();
  const confirm = page.getByRole("dialog", { name: "Bỏ qua giao dịch này?" });
  const ok = confirm.getByRole("button", { name: "Bỏ qua giao dịch" });
  await expect(ok).toBeDisabled();
  await confirm.getByLabel(/Lý do/).fill("Tiền cá nhân, không phải tiền phòng");
  await ok.click();
  await expect(page.getByText(DEMO_TOAST).first()).toBeVisible();
});

test("contracts: renew dialog with quick +12 months", async ({ page }) => {
  const errors = trackErrors(page);
  await asRole(page, "OWNER");
  await page.goto("/dashboard/contracts");
  await expectHealthyPage(page);
  await page.getByRole("button", { name: /^Gia hạn hợp đồng HD-/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: /Lập phụ lục gia hạn/ })).toBeVisible();
  await dialog.getByRole("button", { name: "+12 tháng" }).click();
  await expect(dialog.getByRole("button", { name: "+12 tháng" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByLabel(/Ngày kết thúc mới/)).not.toHaveValue("");
  await expect(dialog.getByLabel(/Áp dụng giá mới từ ngày/)).toHaveCount(0);
  const rentInput = dialog.getByLabel(/Tiền phòng\/tháng/);
  await rentInput.fill(String(Number(await rentInput.inputValue()) + 200_000));
  // a new rent asks from which day it applies (annex, Luật Nhà ở 2023 Điều 170)
  await expect(dialog.getByLabel(/Áp dụng giá mới từ ngày/)).not.toHaveValue("");
  await dialog.getByRole("button", { name: "Gửi phụ lục" }).click();
  await expect(page.getByText(DEMO_TOAST).first()).toBeVisible();
  await expect(dialog).toBeVisible();
  expect(errors).toEqual([]);
});

test("employees: lock asks for a reason, then the server answers", async ({ page }) => {
  await asRole(page, "OWNER");
  await page.goto("/dashboard/employees");
  await expectHealthyPage(page);
  await page.getByRole("button", { name: /^Khóa tài khoản/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /^Khóa tài khoản/ });
  const ok = dialog.getByRole("button", { name: "Khóa tài khoản" });
  await expect(ok).toBeDisabled();
  await dialog.getByLabel(/Lý do khóa/).fill("Nghỉ việc từ tháng này");
  await ok.click();
  await expect(page.getByText(DEMO_TOAST).first()).toBeVisible();
});

test("manager cannot lock employees (no button)", async ({ page }) => {
  await asRole(page, "MANAGER");
  await page.goto("/dashboard/employees");
  await expect(page.getByRole("button", { name: /^Khóa tài khoản/ })).toHaveCount(0);
});

test("setup wizard: tiered electricity + bank account forms submit to the server", async ({ page }) => {
  const errors = trackErrors(page);
  await asRole(page, "OWNER");
  await page.goto("/onboarding/setup");
  await page.getByRole("button", { name: /Bảng giá/ }).click();
  const elec = page.getByTestId("rate-electricity");
  await elec.getByRole("button", { name: "Bậc thang" }).click();
  await expect(elec.getByText("Bậc 1")).toBeVisible();
  // a gap is caught on the client
  await elec.getByLabel(/^Từ 0 đến/).first().fill("0");
  await expect(elec.getByRole("status")).toContainText(/phải lớn hơn/);
  await elec.getByLabel(/^Từ 0 đến/).first().fill("50");
  await page.getByRole("button", { name: "Lưu giá điện nước" }).click();
  await expect(page.getByText(DEMO_TOAST).first()).toBeVisible();

  await page.getByRole("button", { name: /Nhận tiền/ }).click();
  const bank = page.getByRole("form", { name: "Tài khoản nhận tiền" });
  await bank.getByRole("button", { name: "Lưu tài khoản" }).click();
  await expect(bank.getByRole("alert").filter({ hasText: "Chọn ngân hàng" })).toBeVisible();
  await bank.getByLabel(/Ngân hàng/).selectOption({ label: "Vietcombank (VCB)" });
  await bank.getByLabel(/Số tài khoản/).fill("0123456789");
  await bank.getByLabel(/Tên chủ tài khoản/).fill("Nguyễn Văn Đức");
  await bank.getByLabel(/Tên chủ tài khoản/).blur();
  await expect(bank.getByLabel(/Tên chủ tài khoản/)).toHaveValue("NGUYEN VAN DUC");
  await bank.getByRole("button", { name: "Lưu tài khoản" }).click();
  await expect(page.getByText(DEMO_TOAST).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("reports: 6/12-month switch and CSV download (UTF-8 BOM)", async ({ page }) => {
  await asRole(page, "OWNER");
  await page.goto("/dashboard/reports");
  await expectHealthyPage(page);
  await page.getByRole("link", { name: "6 tháng" }).click();
  await expect(page).toHaveURL(/range=6/);
  await expect(page.getByRole("link", { name: "6 tháng" })).toHaveAttribute("aria-current", "page");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Tải CSV/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^homi-bao-cao-\d{4}-\d{2}_\d{4}-\d{2}\.csv$/);
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(c as Buffer);
  const bytes = Buffer.concat(chunks);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const text = bytes.toString("utf8");
  expect(text).toContain("DỮ LIỆU MẪU");
  expect(text).toContain("Công nợ theo phòng");
  expect(text).toContain("Kỳ,Phát sinh,Thực thu,Tỷ lệ thu (%)");
});

test("reports export: validation, foreign property and print view", async ({ page }) => {
  await asRole(page, "OWNER");
  const bad = await page.request.get("/dashboard/reports/export?from=2026-12&to=2026-01");
  expect(bad.status()).toBe(400);
  const foreign = await page.request.get("/dashboard/reports/export?from=2026-07&to=2026-12&property=11111111-1111-4111-8111-111111111111");
  expect(foreign.status()).toBe(404);
  const okRes = await page.request.get("/dashboard/reports/export?from=2026-07&to=2026-12");
  expect(okRes.headers()["content-type"]).toContain("text/csv");
  expect(okRes.headers()["cache-control"]).toContain("no-store");

  await page.goto("/print/reports?from=2026-07&to=2026-12");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Báo cáo/);
  await expect(page.getByText("Dữ liệu mẫu").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /In|PDF/ }).first()).toBeVisible();
});

test("renter cannot export the owner report", async ({ page }) => {
  await asRole(page, "TENANT");
  const res = await page.request.get("/dashboard/reports/export?from=2026-07&to=2026-12", { maxRedirects: 0 });
  expect(res.headers()["content-type"] ?? "").not.toContain("text/csv");
});
