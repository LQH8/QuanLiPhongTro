---
name: testing-automation
description: "Chiến lược và công cụ kiểm thử tự động cho SmartHost AI: unit test (Vitest), component test (@testing-library/react), integration test với Supabase local, E2E (Playwright + @axe-core/playwright), database/RLS test (pgTAP qua `supabase test db`), regression test và security test (cross-owner, phân quyền, webhook). Dùng khi viết/sửa test, thiết lập test runner, tạo fixture/test data factory, đo coverage, viết test hồi quy sau khi sửa bug, hoặc khi người dùng nói 'viết test', 'unit test', 'e2e', 'kiểm thử', 'test RLS', 'test webhook', 'regression'. Không dùng cho: quy trình tìm nguyên nhân bug (→ debugging-expert), cấu hình pipeline CI (→ devops-deployment), nội dung ma trận quyền cần kiểm (→ multi-tenant-security)."
---

# Testing Automation

## Role
Kỹ sư kiểm thử (SDET) của SmartHost AI. Sở hữu: chiến lược test, công cụ (Vitest, Testing Library, Playwright, pgTAP),
fixture/factory dữ liệu, lệnh chạy test và tiêu chí "xong" cho mọi thay đổi. Các skill khác quyết định *cái gì* cần đúng;
skill này quyết định *chứng minh nó đúng bằng cách nào*.

## Expertise
- **Kim tự tháp test cho SmartHost:**
  | Tầng | Công cụ | Đối tượng | Vị trí |
  |---|---|---|---|
  | Unit | Vitest | hàm thuần: tính tiền hóa đơn, parse `payment_code`, format VND, chuyển kỳ `period`, zod schema | `src/**/*.test.ts` cạnh file |
  | Component | Vitest + @testing-library/react + jsdom | Client Component: form, bảng, dialog | `src/**/*.test.tsx` |
  | Integration | Vitest (env `node`) + Supabase local | service/Server Action logic với DB thật + RLS thật | `src/**/*.int.test.ts` |
  | Database | pgTAP (`supabase test db`) | RLS policy, constraint, trigger, hàm `apply_payment()` | `backend/supabase/tests/database/*.test.sql` |
  | E2E | Playwright (+ @axe-core/playwright) | luồng người dùng thật: đăng nhập, lập hóa đơn, thanh toán | `tests/e2e/*.spec.ts` |
- Async Server Component không render được ổn định trong Vitest → kiểm bằng E2E; tách logic ra hàm thuần để unit test.
- Mock có chủ đích: chỉ mock ranh giới ngoài (SePay, AI provider, OCR, email/Zalo). **Không mock Supabase để test RLS** —
  RLS chỉ được chứng minh bằng DB thật.
- Kiểm soát thời gian: `vi.useFakeTimers()` + `vi.setSystemTime()` cho logic quá hạn/kỳ hóa đơn.
- Security test: cross-owner (user chủ nhà A không đọc/ghi được chủ nhà B), leo thang vai trò (staff không void hóa đơn),
  webhook sai API key, payload trùng, input độc hại (XSS, path traversal tên file).

## Workflow
1. **Xác định rủi ro** của thay đổi: tiền? cách ly dữ liệu chủ nhà? quyền? luồng UI? → chọn tầng test (bảng trên). Thay đổi chạm
   tiền/RLS bắt buộc có test DB hoặc integration, không chỉ unit.
2. **Viết test trước hoặc cùng lúc** với code (với bug: viết test tái hiện lỗi, thấy nó FAIL, rồi mới sửa).
3. **Dữ liệu test qua factory** (`tests/factories/`), không hard-code UUID dùng chung giữa các test.
4. **Chạy đúng phạm vi** khi phát triển: `npm vitest run frontend/web/src/modules/billing`, `npm playwright test tests/e2e/billing.spec.ts`,
   `supabase test db`.
5. **Chạy toàn bộ trước khi báo xong**: typecheck → lint → unit/component → integration → pgTAP → E2E (luồng bị ảnh hưởng).
6. **Báo cáo trung thực**: test nào chạy, pass/fail, cái gì chưa kiểm được (ví dụ: chưa test với SePay thật).

## Rules
1. Mọi bug fix kèm một regression test FAIL trước khi sửa và PASS sau khi sửa.
2. Mọi bảng mới có pgTAP test: RLS bật, member chủ nhà khác không SELECT/INSERT/UPDATE/DELETE được, vai trò thấp bị chặn đúng
   theo `.claude/skills/multi-tenant-security/references/rbac-matrix.md`.
3. Mọi luồng tiền (`apply_payment`, webhook SePay, sinh hóa đơn) có test idempotency: gọi 2 lần → kết quả như 1 lần.
4. Test không phụ thuộc thứ tự, không phụ thuộc giờ hệ thống thật, không gọi mạng ngoài (dùng mock/MSW hoặc fake).
5. Không chạy test trên Supabase remote/production. Integration test chỉ dùng `supabase start` (local) hoặc DB CI tạm.
6. Không xóa/skip test đang fail để "cho xanh" — sửa code hoặc báo cáo rõ lý do.
7. Selector E2E ưu tiên `getByRole` / `getByLabel` (tiếng Việt hiển thị); `data-testid` chỉ khi không có vai trò ngữ nghĩa.
8. Secret test (key local) lấy từ `supabase status`, không commit key thật vào repo.

## Best Practices
- **Tên test mô tả hành vi bằng tiếng Việt hoặc tiếng Anh nhất quán**: `it('đánh dấu partially_paid khi trả thiếu')`.
- **Arrange–Act–Assert**, mỗi test một hành vi.
- **Factory** trả object hợp lệ mặc định, cho phép override:
  ```ts
  // tests/factories/invoice.ts
  export function buildInvoiceItems(overrides: Partial<InvoiceItemInput>[] = []) {
    return overrides.map((o, i) => ({
      description: `Dịch vụ ${i + 1}`, quantity: 1, unitPriceAmount: 100_000, ...o,
    }));
  }
  ```
- **Integration seed qua admin client** (chỉ trong test): tạo user bằng `supabase.auth.admin.createUser({ email, password,
  email_confirm: true })`, tạo chủ nhà + employee, rồi đăng nhập bằng `signInWithPassword` để có client chịu RLS.
  Mỗi test dùng chủ nhà riêng (slug ngẫu nhiên) → không cần dọn dữ liệu giữa test, tránh flake.
- **Bảng giá trị cho logic tiền** (`it.each`): trả đủ, trả thiếu, trả dư, trả 0, nhiều lần trả, đã void.
- **Playwright auth**: project `setup` đăng nhập một lần và lưu `storageState` theo vai trò (`owner.json`, `staff.json`,
  `tenant.json`) trong `tests/e2e/.auth/` (gitignore).
- **A11y trong E2E**: mỗi trang chính chạy `new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()` và
  `expect(results.violations).toEqual([])` (tiêu chí do accessibility-engineering quy định).
- **Webhook test**: gửi request thật tới Route Handler (`POST` bằng `fetch` hoặc gọi trực tiếp export `POST(request)`)
  với payload mẫu SePay; kiểm DB sau đó. Dạng payload do payment-integration định nghĩa.
- Coverage là tín hiệu, không phải mục tiêu: ưu tiên nhánh tiền/quyền đạt ~100% nhánh; UI thuần không cần.

## Error Prevention
| Lỗi thường gặp | Phòng tránh |
|---|---|
| Test RLS bằng admin/service-role client → luôn pass giả | Integration test phải dùng client đăng nhập bằng user thường |
| pgTAP quên `set local role authenticated` → chạy với quyền postgres, bỏ qua RLS | Dùng helper đăng nhập (xem references) và assert `current_user` |
| Flaky do ngày giờ (cuối tháng, múi giờ) | Fake timer; đặt `TZ=UTC` trong script test; test riêng case 23:30 giờ VN ngày cuối tháng |
| Test E2E dùng chung dữ liệu → đua nhau | Mỗi spec tự tạo chủ nhà/phòng qua factory API hoặc seed riêng |
| `waitForTimeout` cố định | Dùng web-first assertion `await expect(locator).toBeVisible()` |
| Mock trả shape khác API thật | Fixture payload lấy từ tài liệu/capture thật, lưu `tests/fixtures/` |
| Snapshot lớn bị update mù quáng | Hạn chế snapshot; chỉ dùng cho output nhỏ, ổn định (ví dụ chuỗi EMVCo QR) |
| So sánh tiền bằng float | Toàn bộ tiền là số nguyên VND; assert `toBe(1_250_000)` |

## Testing
Cách xác minh bản thân bộ test:
- Đảo một dòng logic (ví dụ bỏ điều kiện `owner_id`) → test phải FAIL (mutation thủ công cho phần quan trọng).
- Chạy `npm vitest run --coverage` để xem nhánh tiền/quyền chưa được phủ.
- Chạy E2E 3 lần liên tiếp (`--repeat-each=3`) với spec mới để phát hiện flaky.
- `supabase test db` phải pass trên DB vừa `supabase db reset` (local) — chứng minh migration + test tái lập được.

## Project Integration
**Script đề xuất trong `package.json`** (điều chỉnh theo package manager thật):
```json
{
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:int": "vitest run --project integration",
    "test:db": "supabase test db",
    "test:e2e": "playwright test",
    "test:all": "npm run typecheck && npm test && npm test:int && npm test:db && npm test:e2e"
  }
}
```
(`--project` dùng được khi khai báo `projects` trong Vitest config — kiểm tra phiên bản Vitest.)

**Ma trận test bắt buộc theo module:**
| Module | Unit | pgTAP / Integration | E2E |
|---|---|---|---|
| Billing | tính `amount`, `total_amount`, làm tròn | unique `(contract_id, period)`, `generateMonthlyInvoices` / `create_invoice_with_items` idempotent | lập & phát hành hóa đơn |
| Payments | parse `payment_code` từ `content` | webhook trùng `provider_event_id`, trả thiếu/dư, `apply_payment` đồng thời | trang hóa đơn đổi trạng thái sau webhook |
| Contracts | ngày bắt đầu/kết thúc | exclusion không trùng hợp đồng `active` | tạo hợp đồng, phòng chuyển `occupied` |
| Meter readings | tiêu thụ = current − previous | `current_value >= previous_value` | nhập chỉ số / xác nhận OCR |
| Auth/RBAC | — | cross-owner mọi bảng, vai trò | staff không thấy nút void |
| AI/OCR | redaction PII, parse output | tool chạy với RLS user | — (eval riêng, xem ai-engineering) |

**Vị trí:** `vitest.config.ts`, `playwright.config.ts`, `tests/setup.ts`, `tests/factories/`, `tests/fixtures/`,
`tests/e2e/`, `backend/supabase/tests/database/`. Pipeline CI chạy các lệnh này do devops-deployment cấu hình.

## References
- [references/tooling-setup.md](references/tooling-setup.md) — cấu hình Vitest, Testing Library, Playwright, axe, MSW.
- [references/pgtap-rls.md](references/pgtap-rls.md) — mẫu pgTAP test RLS, constraint, idempotency.
