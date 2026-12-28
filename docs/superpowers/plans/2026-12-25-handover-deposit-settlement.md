# Biên bản bàn giao + quyết toán cọc — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Biên bản nhận/trả phòng có ảnh + chữ ký, khóa sau ký, và quyết toán cọc trừ nợ bằng khoản thanh toán `deposit`.

**Architecture:** 3 bảng mới + bucket private, mọi ghi qua 3 RPC SECURITY DEFINER (tiền chỉ đi qua `private.apply_payment_core`).
`@smarthost/api-client` gói RPC thành `mutations.*`; web gọi qua Server Actions (`guardedAction`); ảnh/chữ ký tải thẳng từ
trình duyệt lên Storage theo RLS, đọc bằng signed URL ngắn hạn.

**Tech Stack:** Postgres/Supabase (PGlite validate), TypeScript, Zod 4, Next.js 16 App Router, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-25-handover-deposit-settlement-design.md`

## Global Constraints
- Migration riêng `backend/supabase/migrations/20261227000100_handover_deposit_settlement.sql`; **không** đẩy lên Supabase khi chưa được duyệt.
- Đổi schema = migration + `packages/types/src/database.ts` + `docs/DATABASE_DESIGN.md` cùng lúc.
- Tiền: VND `bigint`, hậu tố `_amount`; `paid_amount` chỉ đổi qua `apply_payment_core`; không DELETE dữ liệu tài chính.
- Lỗi nghiệp vụ `raise exception 'CODE' using errcode='P0001'`, map trong `backend/api/src/errors.ts`.
- `ownerId` luôn từ session; không thêm/sửa dữ liệu mẫu (demo chỉ đọc → `DEMO_READ_ONLY`).
- UI tiếng Việt, token màu (brand:check), không hex/palette thô; không commit/push khi chưa được yêu cầu.

## Review Focus
1. Gọi `settle_deposit` hai lần (bấm đúp, mạng chập) → lần hai trả lại bản quyết toán cũ, không trừ cọc lần hai.
2. Cọc nhỏ hơn nợ → chỉ trừ tới hết cọc theo hóa đơn hạn cũ trước; hóa đơn còn lại vẫn mở; refund = 0.
3. Hợp đồng còn hóa đơn nháp (hóa đơn tháng cuối chưa phát hành) → `DRAFT_INVOICE_PENDING`, không trừ gì.
4. Người thuê A mở đường dẫn ảnh/biên bản của hợp đồng B (cùng chủ) → không đọc được (RLS + storage).
5. Sửa biên bản sau khi đã ký (`save_handover_report` trên report `completed`) → `HANDOVER_LOCKED`.

---

### Task 1: Database — bảng, RPC, bucket, kiểm tra PGlite

**Files:**
- Create: `backend/supabase/migrations/20261227000100_handover_deposit_settlement.sql`
- Create: `scripts/lib/handover-checks.mjs`; Modify: `scripts/validate-migrations.mjs` (gọi `runHandoverChecks` sau `runAiUsageChecks`)
- Modify: `packages/types/src/database.ts`, `packages/types/src/enums.ts`, `docs/DATABASE_DESIGN.md`

**Interfaces — Produces:**
- Bảng `handover_reports`, `handover_items`, `deposit_settlements` (cột như spec §Dữ liệu); `payments.method` check thêm `'deposit'`.
- `public.save_handover_report(p_contract_id uuid, p_kind text, p_items jsonb, p_note text) returns uuid` — tạo/ghi đè nháp
  (xóa-chèn lại `handover_items` của nháp). `move_in` cần hợp đồng `active`; `move_out` cần `terminated`. Item:
  `{asset_id?, name, quantity 1–999, condition, unit_compensation_amount ≥0, damaged_quantity 0..quantity, charge_amount 0..1e9, note?, photo_paths ≤3}`;
  mỗi path phải bắt đầu `<owner_id>/<report_id>/`. Lỗi: `HANDOVER_LOCKED`, `CONTRACT_NOT_ACTIVE`, `CONTRACT_NOT_TERMINATED`, `INVALID_INPUT`.
- `public.complete_handover_report(p_report_id uuid, p_tenant_signed_name text, p_tenant_signature_path text, p_owner_signature_path text) returns uuid`
  — khóa; `move_out` cập nhật `room_assets.condition` theo `asset_id`. Lỗi: `HANDOVER_LOCKED`, `INVALID_INPUT`.
- `public.settle_deposit(p_contract_id uuid, p_refund_method text, p_note text) returns public.deposit_settlements`
  — idempotent (đã có → trả bản cũ); khóa hợp đồng `for update`; lỗi `CONTRACT_NOT_TERMINATED`, `HANDOVER_REQUIRED`
  (chưa có biên bản trả phòng `completed`), `DRAFT_INVOICE_PENDING`. Thuật toán trừ cọc như spec §Quy tắc tiền,
  idempotency key mỗi khoản `'deposit:' || contract_id || ':' || invoice_id`; `notify` người thuê.
- `reverse_payment` từ chối `method='deposit'` → `DEPOSIT_OFFSET_LOCKED` (sửa bản mới nhất của hàm, giữ nguyên phần còn lại).
- Quyền: tất cả RPC OWNER/MANAGER (`has_owner_access(owner, array['OWNER','MANAGER'])`); RLS select phía chủ `can_access_room`,
  người thuê `contract_id = any(private.my_contract_ids())`; revoke insert/update/delete trên 3 bảng; audit trigger.
- Bucket `handover-files` (private, 5 MB, jpeg/png/webp/heic); `private.can_read_handover_object(name)`; policy select/insert
  (insert: OWNER/MANAGER của `object_owner(name)`), không update/delete.
- Types: `HandoverReport`, `HandoverItem`, `DepositSettlement`, `HANDOVER_KINDS`, `HANDOVER_STATUSES`; `PAYMENT_METHODS` thêm `"deposit"`; `Tables` thêm 3 bảng.

- [ ] **Step 1:** Viết `scripts/lib/handover-checks.mjs` (`export async function runHandoverChecks(ctx)`, dùng helper `asUser/asSuperuser/expectError/one/check/assertEq` như `batch2-checks.mjs`) với các check:
  - luồng đầy đủ: ownerA tạo hợp đồng, cọc 3.000.000, 1 hóa đơn mở 1.000.000 → move_in nháp → complete → terminate → move_out với 1 món `charge_amount 500000` → complete → `settle_deposit` → `debt_offset_amount=1000000, damage_covered_amount=500000, refund_amount=1500000, damage_unpaid_amount=0`; hóa đơn `paid`; 1 payment `method='deposit'`.
  - gọi lại `settle_deposit` → cùng id, vẫn 1 payment deposit (Review Focus 1).
  - cọc 500.000 với 2 hóa đơn 400.000 (hạn 01) và 300.000 (hạn 02) → hóa đơn 1 `paid`, hóa đơn 2 `partially_paid`/`overdue` còn 200.000, refund 0 (Focus 2).
  - còn hóa đơn nháp → `DRAFT_INVOICE_PENDING` và không có payment mới (Focus 3).
  - `save_handover_report` trên report completed → `HANDOVER_LOCKED` (Focus 5); thiếu biên bản trả → `HANDOVER_REQUIRED`.
  - tenant / ownerB gọi RPC → FORBIDDEN; tenant đọc được report của mình, không đọc report của hợp đồng khác; ghi trực tiếp bảng → permission denied (Focus 4).
  - `reverse_payment` khoản deposit → `DEPOSIT_OFFSET_LOCKED`.
- [ ] **Step 2:** `npm run db:validate` → các check mới FAIL (bảng/hàm chưa có).
- [ ] **Step 3:** Viết migration (header: WHY + rollback như các migration trước); cập nhật types, enums, DATABASE_DESIGN (3 bảng, 3 RPC, method `deposit`, dòng migration "chưa áp dụng lên Supabase").
- [ ] **Step 4:** `npm run db:validate` → tất cả PASS; `npm run typecheck` → 0 lỗi (sửa mọi `Record<PaymentMethod,…>` thiếu `deposit`, vd. `PAYMENT_METHOD_LABEL.deposit = "Trừ tiền cọc"`).

### Task 2: api-client — schemas, mutations, mã lỗi

**Files:**
- Create: `packages/schemas/src/handover.ts` (export từ `packages/schemas/src/index.ts`); `backend/api/src/mutations/handover.ts` (export trong `mutations/index.ts`); `backend/api/src/mutations/handover.test.ts`
- Modify: `backend/api/src/errors.ts`; `backend/api/src/testing/fake-supabase.ts` nếu cần handler RPC mới

**Interfaces:**
- Consumes: RPC Task 1.
- Produces (schemas): `handoverItemSchema`, `saveHandoverSchema {contractId, kind, items[], note?}`, `completeHandoverSchema {reportId, tenantSignedName (2–120), tenantSignaturePath, ownerSignaturePath}`, `settleDepositSchema {contractId, refundMethod: "cash"|"bank_transfer", note?}`.
- Produces (mutations):
  - `getHandoverBundle(c, ownerId, {contractId}) → ActionResult<HandoverBundle>`; `HandoverBundle = { contract: {id, contractNo, roomId, roomCode, status, depositAmount, primaryTenantName}, assets: RoomAsset[], moveIn: HandoverReportView | null, moveOut: HandoverReportView | null, settlement: DepositSettlement | null, openInvoices: Array<{id, invoiceNo, dueDate, remaining}>, draftInvoices: number }`; `HandoverReportView = HandoverReport & { items: HandoverItem[] }`.
  - `saveHandoverReport(c, ownerId, SaveHandoverInput) → ActionResult<{id}>`; `completeHandoverReport(c, ownerId, input) → ActionResult<{id}>`; `settleDeposit(c, ownerId, input) → ActionResult<DepositSettlement>`.
  - `previewSettlement(bundle) → {deposit, debtOffset, damage, damageCovered, refund, damageUnpaid}` — thuần, cùng thuật toán với DB, chỉ để hiển thị.
- Mã lỗi mới trong `errors.ts`: `HANDOVER_LOCKED`, `HANDOVER_REQUIRED`, `CONTRACT_NOT_TERMINATED`, `DRAFT_INVOICE_PENDING`, `DEPOSIT_OFFSET_LOCKED` với câu tiếng Việt.

- [ ] **Step 1:** Test `handover.test.ts`: validation sai → `VALIDATION_ERROR` không gọi RPC; hợp đồng của chủ khác → `NOT_FOUND`; `P0001 DRAFT_INVOICE_PENDING` → mã + câu tiếng Việt; `previewSettlement` cho 3 ca của Task 1 Step 1 (đủ, thiếu cọc, đền bù vượt cọc: cọc 1.000.000, nợ 0, đền bù 1.500.000 → covered 1.000.000, unpaid 500.000, refund 0).
- [ ] **Step 2:** `npx vitest run src/mutations/handover.test.ts` (trong `backend/api`, PowerShell) → FAIL.
- [ ] **Step 3:** Implement theo Interfaces (mẫu: `move-out.ts`).
- [ ] **Step 4:** Test PASS; `npm run typecheck` sạch.

### Task 3: Web — server actions + signed URL

**Files:**
- Create: `frontend/web/src/lib/server/handover-actions.ts`, `frontend/web/src/lib/server/handover-actions.test.ts`

**Interfaces — Produces:** `handoverBundleAction({contractId})` (demo: dựng từ data source, report/settlement = null), `saveHandoverAction`, `completeHandoverAction`, `settleDepositAction` (đều `guardedAction` capability `contract.manage`, revalidate `/dashboard/contracts`, `/dashboard/invoices`, `/dashboard/payments`), `handoverFileUrlsAction({paths: string[]}) → Record<path, signedUrl>` (TTL 300s, chỉ path bắt đầu bằng `ownerId/`, tối đa 40 path); `tenantHandoverAction({contractId})` cho cổng người thuê (session TENANT, RLS lọc).
- [ ] **Step 1:** Test: chưa đăng nhập → `UNAUTHENTICATED`; STAFF → `FORBIDDEN`; demo ghi → `DEMO_READ_ONLY`; path của chủ khác bị loại khỏi `handoverFileUrlsAction`.
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS (vitest web, PowerShell).

### Task 4: Web — giao diện chủ trọ + bản in

**Files:**
- Create: `frontend/web/src/components/owner/handover/` — `signature-pad.tsx` (canvas pointer events, nút "Ký lại", `toBlob('image/png')`), `photo-picker.tsx` (`<input type=file accept="image/*" capture="environment">`, nén về ≤ 1600px JPEG trước khi tải, ≤ 3 ảnh), `report-editor.tsx` (danh sách món: tình trạng, số hỏng, tiền đền bù gợi ý = số hỏng × đơn giá, ghi chú, ảnh; ảnh lúc nhận hiện cạnh khi `kind=move_out`), `sign-step.tsx`, `settlement-step.tsx`, `handover-dialog.tsx` (nút `HandoverButton` cho hợp đồng active → nhận phòng; `SettleDepositButton` cho hợp đồng terminated → 3 bước), `upload.ts` (tải lên `handover-files/<ownerId>/<reportId>/<uuid>.<ext>` bằng browser client).
- Create: `frontend/web/src/app/print/handover/[id]/page.tsx` (A4, ảnh, chữ ký, bảng quyết toán, nút In).
- Modify: `frontend/web/src/app/dashboard/contracts/page.tsx` (gắn 2 nút), `frontend/web/src/components/owner/move-out.tsx` (màn kết quả: nút "Kiểm tra thiết bị & quyết toán cọc"; bỏ câu "chỉ là tạm tính"), `frontend/web/src/app/dashboard/payments/page.tsx` + `components/shared/invoice-detail.tsx` (icon/nhãn cho `deposit`).
- Quy tắc UI: ảnh tải lên ngay khi chọn (cần `reportId` → lưu nháp trước khi cho chụp ảnh); "Quyết toán" bị khóa khi `draftInvoices > 0` với lời giải thích và link tới hóa đơn; số tiền hiển thị từ `previewSettlement`, kết quả cuối lấy từ server.
- [ ] **Step 1:** `npm run typecheck`, `npm run lint`, `npm run brand:check` sạch.
- [ ] **Step 2:** Thêm e2e demo `frontend/web/e2e/owner-handover.spec.ts`: trang Hợp đồng có nút "Biên bản nhận phòng" trên hợp đồng đang thuê; mở được hộp thoại, thấy danh sách thiết bị hoặc trạng thái trống; bấm lưu → thông báo dữ liệu mẫu. Chạy → PASS.

### Task 5: Cổng người thuê

**Files:** Modify `frontend/web/src/app/portal/contract/page.tsx` (thẻ "Biên bản bàn giao": nhận/trả, tình trạng, ảnh, chữ ký, bảng quyết toán, link bản in); `print/handover/[id]` cho phép người thuê của hợp đồng đó (RLS).
- [ ] **Step 1:** typecheck/lint sạch; e2e tenant portal hiện có vẫn PASS.

### Task 6: Kiểm tra toàn bộ
- [ ] `npm run db:validate`, `npm run typecheck`, `npm run lint`, `npm run brand:check`, `npm test`, build demo + e2e đầy đủ; cập nhật `docs/DEEP_AUDIT.md` (B-M7 → đã có, chờ áp DB) và `docs/DEVELOPMENT_STATUS.md`. Không commit.
