# DEVELOPMENT_STATUS — Homi

> Nguồn theo dõi tiến độ chính thức (quy tắc: [AGENTS.md](../AGENTS.md)). Mọi AI cập nhật file này sau mỗi task.
> Cập nhật: **2026-12-19** · bởi Claude Code (Lead) · Kết quả kiểm thử chi tiết: [QA_REPORT.md](QA_REPORT.md) · Lộ trình: [ROADMAP.md](ROADMAP.md)

## 1. Tóm tắt

| Hạng mục | Trạng thái | Bằng chứng |
|---|---|---|
| Monorepo (npm workspaces) | ✅ Tested | 5 package typecheck strict · 44 unit test |
| Website (Next.js 16.5) | ✅ UI Verified (demo) · 🟡 các luồng ghi mới chưa chạy trên Supabase thật | build demo OK · e2e 228 passed / 27 skipped / 1 chập chờn (chạy lại đạt) · unit web 237 |
| Mobile (Expo SDK 58) | ✅ UI Verified (demo, bản build) · 🟡 chưa test thiết bị thật | tsc · bundle Android · QA web export |
| Database (Supabase/Postgres) | ✅ 25/25 migration đã áp lên project Homi (2 migration 20261218 áp 2026-12-19, có phê duyệt) · 🟡 pgTAP chưa chạy (không có Docker) | 34 bảng remote khớp `packages/types` · db:validate 86/86 |
| Backend (mutations, DB functions, webhook) | 🟡 Implemented + unit test | chạy thật cần Supabase |
| Design System & Brand | ✅ UI v3 "quen như app Việt" (web + mobile, demo) — chờ chủ dự án duyệt | `brand:check` 0 vi phạm · test drift token · review ảnh chụp `.impeccable/review/` |
| Bảo mật (red team) | ✅ 21 finding, toàn bộ HIGH/MED đã sửa + retest (local/demo) | [VULNERABILITY_REGISTER.md](VULNERABILITY_REGISTER.md) |
| Hiệu năng / tải cao | 🟡 Implemented (logging, rate limit, telemetry batch, RLS InitPlan) · ⬜ **chưa chạy k6 trên staging** — chưa được tuyên bố chịu 1.000 người dùng đồng thời | [LOAD_TEST_PLAN.md](LOAD_TEST_PLAN.md) |
| AI Assistant | 🟡 Đã code (web chủ nhà + cổng người thuê + app mobile), chạy bằng **Gemini** (mặc định khi có `GEMINI_API_KEY`) hoặc Claude (`AI_PROVIDER`); chưa chạy với khóa thật | AI-001, AI-003 |
| OCR | 🟡 Đọc số đồng hồ bằng AI vision (Gemini/Claude theo `AI_PROVIDER`, `OCR_ENGINE=ai\|fake\|off`), chủ/quản lý xác nhận trước khi lưu, tem QR dán đồng hồ; ⬜ chưa đo độ chính xác (cần ~100 ảnh thật có nhãn) | OCR-001 |
| Deployment | ⬜ Chưa | cần Supabase project + Vercel |

**Lỗi đang mở:** không có lỗi CRITICAL/HIGH. 5 lỗi đã ghi nhận: 4 FIXED (đã xác minh lại), 1 WONTFIX (hành vi framework, không lộ dữ liệu).

**Blocker chính:** chưa có Supabase (máy không có Docker; chưa có project cloud). Mọi luồng **ghi** đang trả
`DEMO_READ_ONLY` (chế độ demo) hoặc chưa kiểm được. → cần chủ dự án tạo Supabase project và cung cấp khóa qua `.env.local`.

## 2. Task đã hoàn thành

| Task | Module | AI | Kết quả | Kiểm thử |
|---|---|---|---|---|
| SETUP-001 | Monorepo, scaffold web/mobile (create-next-app, create-expo-app) | Claude Code | Done | install, typecheck |
| CONTRACT-001 | `packages/{config,types,schemas,shared,api-client}` — hợp đồng dữ liệu, Zod, nghiệp vụ tính tiền, VietQR, demo data | Claude Code | Done | 44 unit test |
| DB-001…005 | Migrations 29 bảng + RLS + DB functions + storage, seed, pgTAP (chưa chạy), PGlite validator, SupabaseDataSource, mutations, SePay webhook | Claude Code | Implemented | db:validate 34/34, unit test |
| WEB-001 | Design system, landing, auth, owner dashboard (15 mục), tenant portal (9), admin (9), API webhook/cron | Claude Code (bootstrap UI thay Antigravity) | Done (demo) | build, 59 e2e, 59 unit |
| MOB-001 | App người thuê 14 màn hình, VietQR, quét QR, sửa chữa | Claude Code (bootstrap thay Antigravity) | Done (demo) | tsc, bundle, QA web export |
| DOCS-001 | SRS, ARCHITECTURE, API_SPECIFICATION, SECURITY, UI_UX, ROADMAP, ADR 0001–0003, README, đồng bộ 22 skills | Claude Code | Done | skill validator |
| AI-003 | Trợ lý AI chạy được bằng Gemini: `AI_PROVIDER` + `GEMINI_API_KEY`, `@google/genai` 3.9, vòng function calling thủ công không lưu trạng thái (`gemini-agent.ts`, gửi lại nguyên `thoughtSignature`), dùng chung 10 tool chỉ đọc + `executeTool`; Claude giữ làm lựa chọn thay thế. Model mặc định `gemini-3.5-flash-lite` (đo 1–4 s/câu; `gemini-3.8-flash` 9–20 s/lượt). Công cụ hóa đơn báo trạng thái như màn hình ("Quá hạn (N ngày)") | Claude Code | Done — đã chạy thật với khóa Gemini trên **dữ liệu mẫu** (4 câu: nợ, hợp đồng, prompt injection bị từ chối, hóa đơn người thuê); chưa có bộ eval 20–50 câu | vitest gemini-agent 7, env +1, tools +2 |
| AI-001 | Trợ lý AI: `/api/ai/chat` (Claude Messages API, vòng tool tự viết ≤5 vòng, stream NDJSON/JSON), 10 tool chỉ đọc theo phiên (chủ nhà 6, người thuê 4), không tool ghi; trang `/dashboard/ai`, `/portal/assistant`, màn mobile `assistant`; giới hạn 30 lượt/10 phút/người; log chỉ metadata | Claude Code | Done (code) — chưa gọi model thật (chưa có khóa); chưa có eval set | vitest 13 (tool, vòng lặp, injection HTML), curl 401/400/stream/JSON với khóa giả, ảnh chụp UI |
| BRAND-001 | Bảng màu chính thức, Inter, BRAND_GUIDELINE, `brand:check`, test drift | Claude Code | Done | brand:check pass |
| QA-001 | Bộ QA Playwright theo vai trò + bảo mật + responsive; sửa BUG-001/002/004/005 | Claude Code | Done | xem QA_REPORT |
| UI-004 | Thiết kế lại toàn bộ giao diện "Homi" (teal/mint + coral/amber/sky/emerald/ruby, Plus Jakarta Sans, hero gradient, viên trượt, receipt hóa đơn, chụp đồng hồ, bộ xem thử trạng thái trên banner demo) — web chủ nhà, cổng người thuê, admin, public, mobile | Claude Code (+ agent phụ) | Đang hoàn thiện | typecheck, brand:check, lint, ảnh chụp từng màn |
| UI-005 | Đợt 1 — sửa lỗi hiển thị: một nguồn trạng thái phòng (`ROOM_STATUS`, `RoomStatusBadge`), hóa đơn quá hạn suy ra khi hiển thị (`displayInvoiceStatus`), cảnh báo điện nước bất thường (`detectUsageAnomaly`), biểu đồ lấp đầy khớp thẻ "hiện tại", trang Khách thuê không tràn ở 360px | Claude Code (+ agent phụ) | Done (demo) | unit shared/web, e2e responsive, ảnh chụp desktop + 390px |
| STEP2-001 | Đợt 2 — nối server action + UI: sửa khu trọ/phòng/người thuê (điền sẵn), mời người thuê dùng app (3 trạng thái tài khoản), trang `/invitations` (người thuê + nhân viên, hỏi xác nhận trước khi nhận), hồ sơ xác minh chủ nhà ↔ duyệt admin, xem giấy tờ qua bước riêng (`openVerificationDocumentAction`: kiểm tra chủ sở hữu/thư mục, signed URL 60 giây; demo không tạo URL); app mobile có màn lời mời | Claude Code (+ agent phụ) | Implemented — demo trả `DEMO_READ_ONLY`; **chưa chạy với Supabase thật** | vitest step2 11 test, schemas +2, demo +1; e2e `qa/step2.spec.ts` 5 luồng |
| OPS-002 | Thao tác mới nối UI: `reversePaymentAction` (đảo giao dịch qua `reverse_payment()`), `terminateContractAction` (thanh lý qua `terminate_rental_contract`), `createRoomQrAction` (token ngẫu nhiên 32 byte, chỉ lưu sha256 vào `room_qr_codes`; demo trả thẻ mẫu, không ghi) | Claude Code | Implemented — chưa chạy với Supabase thật | vitest mutations (+3) |
| PERF-001 | Request id, logger + redact, rate limit Postgres, auth_events, telemetry batching, RLS performance migration, bộ k6 `tests/load/` | Claude Code | Implemented | unit test, db:validate; k6 **chưa chạy** |
| SEC-001 | Red team / pentest local: 21 finding, sửa HIGH/MED (CSP, safe redirect, invite flow, health `?deep=1` cần CRON_SECRET, hardening migration) | Claude Code | Done (retested local) | tests/security, e2e |
| UI-006 | Lofi Chill v3: nền toàn màn hình cố định (`AppCanvas` ở root layout; vệt sáng mật ong/bạc hà/đào, hạt bụi sáng, mưa tối, dãy nhà phố có cửa sổ sáng ở trang Landing/Auth/Onboarding/`/r/[token]`), sidebar/topbar kính, thẻ trong mờ, VietQR luôn nền trắng, nút "xúc giác" (sheen, nhấn lún, stroke 1.8), animation bậc thang để giữ ~60 fps; giảm chuyển động tắt bụi/mưa/nhấp nháy | Claude Code | Done (demo) — nút chính giữ `#0D8077→#0F766E` thay vì `#14B8A6→#0D9488` để đạt AA với chữ trắng | brand:check, test drift token 67/67, axe sáng + tối 0 vi phạm, ảnh chụp 1440×900 + 390×844 |
| UI-007 | Sửa UI theo đặc tả: thẻ "Chưa đóng tiền" có Nhắc/Thu tiền, tin nhắc nợ (`packages/shared/src/reminder.ts`), Bảo trì = ruby tách khỏi Đã cọc, điện nước dạng bảng + lọc tòa/tầng + "Chỉ hiện phòng chưa ghi" + Enter sang phòng kế, báo cáo bỏ các tháng 0 ở đầu và đồng bộ 6/12 tháng, cổng người thuê hiện "Quá hạn" và ẩn thẻ AI khi chưa cấu hình, bỏ mục "Trợ lý AI" trùng | Claude Code (+ agent phụ) | Done (demo) | unit shared/web, e2e `qa/owner-workspace.spec.ts` |
| WIRE-001 | Nối các mutation có sẵn: đăng ký `?as=TENANT|EMPLOYEE&next=` quay về `/invitations`, nhận lời mời người thuê/nhân viên, hồ sơ xác minh chủ nhà trong Cài đặt, sửa phòng/người thuê/khu trọ | Claude Code (+ agent phụ) | Implemented — demo trả `DEMO_READ_ONLY` | vitest `edit-invite-actions` 32, e2e `invite-edit-wiring` 8 |
| OWNER-OPS-001 | Ghép tay giao dịch SePay (`match_webhook_event`/`dismiss_webhook_event` qua `private.apply_payment_core`), gia hạn hợp đồng (`renew_rental_contract`), khóa/mở nhân viên (`set_employee_locked`), lưu bước 3–4 onboarding (`set_utility_rate`, `save_services`, `save_bank_account`), xuất báo cáo CSV (BOM) + bản in PDF, phản hồi yêu cầu gia hạn/trả phòng của người thuê | Claude Code (+ agent phụ) | Implemented — migration đã áp (2026-12-16), chưa thử trên dữ liệu thật; chưa có xuất .xlsx | vitest owner-ops 12 + mutations, db:validate, pgTAP `10_owner_operations` (chưa chạy), e2e `qa/owner-ops.spec.ts` |
| PORTAL-ADMIN-001 | Người thuê gửi yêu cầu gia hạn/trả phòng, đánh giá sửa chữa, trạng thái hóa đơn realtime; admin khóa/mở chủ nhà (`admin_set_owner_lock`, trang `/account-locked`), tạo/sửa gói, doanh thu Homi (MRR) từ gói dịch vụ, trang `/admin/monitoring` (webhook lỗi, giao dịch chưa ghép, lượt AI, `cron_runs`) | Claude Code (+ agent phụ) | Implemented — migration đã áp (2026-12-16), chưa thử trên dữ liệu thật; lượt AI đang đọc 0 vì `/api/ai/chat` chưa ghi `ai_messages` | pgTAP `03_portal_admin` (chưa chạy), e2e `qa/portal-admin.spec.ts` |
| RENAME-001 | Đổi "SmartHost" → "Homi" trong code, chuỗi UI, tài liệu, `.env.example`; giữ nguyên định danh kỹ thuật (`@smarthost/*`, `SmartHostDataSource`, bundle id/scheme mobile, khóa lưu trữ, migration đã áp) | Claude Code | Done | typecheck, lint, grep |
| AUDIT-001 | Kiểm toán sâu trước bảo vệ ([DEEP_AUDIT.md](DEEP_AUDIT.md)): 2 HIGH nghiệp vụ (hóa đơn tháng cuối của hợp đồng đã thanh lý, ngày gia hạn), 9 MED (thiếu bảng giá, đảo/dư giao dịch SePay, hạn thanh toán, thay đồng hồ…), chặn khai trùng số tài khoản giữa chủ nhà, admin không đọc thô payload SePay; Visual QA 76 ảnh; bộ tài liệu bảo vệ [THESIS_DEMO_KIT.md](THESIS_DEMO_KIT.md) | Claude Code (+ agent phụ) | Done (local/demo) — 2 migration 20261218 đã áp lên Homi (2026-12-19), code chưa push/deploy; B-M7 quyết toán cọc OPEN | unit 387, db:validate 86/86, e2e 228/27 skip, `qa/deep-audit.spec.ts`, axe tối |
| HANDOVER-001 | Biên bản bàn giao (nhận/trả phòng) có ảnh + chữ ký tay, bản in A4, quyết toán cọc (cọc trừ nợ hóa đơn → thanh toán "Trừ tiền cọc", trừ đền bù thiết bị, ghi tiền hoàn); người thuê xem ở cổng; khép B-M7. Spec: `docs/superpowers/specs/2026-12-25-handover-deposit-settlement-design.md` | Claude Code | Done — migration `20261227000100` đã áp lên Homi (2026-12-25); code chưa push | db:validate 117/117, unit web 275 · api 95 · schemas 17 · shared 96, e2e 255/27 skip; review cuối đã sửa 2 lỗi Important (khóa key `deposit:`, mực chữ ký cố định) |
| UTIL-002 | Cảnh báo điện nước bất thường theo **mức thường của chính đồng hồ** (trung vị ≤ 6 kỳ trước, bỏ kỳ thay đồng hồ/kỳ 0; thiếu thì so tháng trước): công tắc "Chỉ hiện đồng hồ bất thường" ở Điện nước, việc "đồng hồ dùng bất thường" ở Tổng quan, lớp 3D "Điện nước". Không migration, không thông báo. Spec: `docs/superpowers/specs/2026-12-25-utility-anomaly-lens-design.md` | Claude Code | Done (local/demo) — code chưa push | unit web 278 · api 96 · shared 103 · schemas 17; e2e 257/27 skip; review cuối: sửa nhãn a11y danh sách phòng 3D, đếm theo đồng hồ, form thẻ dùng mức thường, phòng thiếu 1 đồng hồ = Chưa ghi; e2e `qa/utility-anomaly.spec.ts`, bước lens trong `qa/building-3d.spec.ts` |
| ROOM-3D-2 | Mô hình 3D bản 2 (Phòng › 3D): nắng từ phía trước nên màu phòng khớp chú thích; mở nóc tầng đang chọn / nhấc mái / tách tầng thấy bên trong theo trạng thái thật (hình người = số người đang ở, tối đa 4; đồ đạc minh họa); biển phòng có biểu tượng trạng thái; mái, bồn nước, khung cửa, cây, đèn đường ban đêm. Không thêm thư viện, không đổi DB | Claude Code | Done | unit `building-3d` + e2e `building-3d.spec.ts` |
| ROOM-3D-3 | Đồ đạc thật trong mô hình 3D: phòng mở nóc chỉ vẽ thiết bị có trong `room_assets` (nhận theo tên, giới hạn số lượng mỗi loại, vị trí tương đối); dấu "!" = hỏng, bi vàng = cần bảo trì; phòng chưa nhập thiết bị để trống; tên không nhận ra thì không vẽ, vẫn ở danh sách của phòng. `SmartHostDataSource.listRoomEquipment`. Không đổi DB | Claude Code | Done | unit `equipment`, `interior`, `query` |
| PRIV-002 | Người thuê chỉ thấy phần điện nước của mình trong tháng chuyển đến / chuyển đi: `my_utility_readings()` cắt theo số chốt `meter_handovers`; người thuê không còn đọc trực tiếp `utility_readings` (migration `20270108000100`). Tháng không chốt số vẫn hiện cả tháng, đúng bằng số hóa đơn tính | Claude Code | Done — đã áp lên Homi (2026-12-28) | `reading-share-checks.mjs`, `query.test.ts` |
| SEC-PW-1 | Chặn mật khẩu đã lộ khi đăng ký / đặt lại mật khẩu trên web (Have I Been Pwned, chỉ gửi 5 ký tự đầu của mã băm; dịch vụ lỗi thì bỏ qua). Thay cho tính năng của Supabase cần gói Pro. App điện thoại chưa có | Claude Code | Done | `leaked-password.test.ts`, `reset-password.test.ts` |
| DEPS-2 | 9 cảnh báo npm về 0: `overrides` cho `minimatch` (@expo/fingerprint) và `css-select` (react-native-svg); bỏ khi hai gói này tự nâng | Claude Code | Done | `npm audit`, `expo export` |
| OCR-001a | Tem QR đồng hồ (`/print/meter-stickers`, A4, mỗi phòng × điện/nước → `/dashboard/utilities?scan=<phòng>&meter=`) + đọc số tự động: ảnh nén trên máy (≤1600px, bỏ EXIF/GPS) → bucket private `meter-photos/{owner}/meter/{room}/{period}/{uuid}` → AI đọc, trả gợi ý + độ tin cậy; tin cậy thấp / không đọc được / nhỏ hơn số cũ → bắt xem lại; giữ nguyên số AI → `source=ocr`, sửa → `manual` (vẫn giữ ảnh). Tính 1 lượt AI/lần quét; chỉ OWNER/MANAGER (`ai.use`), STAFF quét QR và tự nhập; demo không gọi AI. Chặn `photoPath` ngoài thư mục của chủ/phòng. Không migration | Claude Code | Done (local/demo) — code chưa push; **chưa đo độ chính xác** | unit web 297 · api 98 · shared 103 · schemas 17; e2e 262/27 skip (1 test chập chờn khi chạy song song — `qa/tenant` / `qa/portal-admin` — chạy lại riêng đều pass); e2e `qa/meter-stickers.spec.ts`. Review cuối đã sửa 6 lỗi Important: hộp thoại không kẹt "Đang đọc" khi lỗi; số AI chưa chắc không tự điền; server không nhận nhãn `ocr` thiếu ảnh và bỏ độ tin cậy ở bản nhập tay; ảnh không giải mã được (HEIC) bị từ chối thay vì tải bản gốc còn GPS (áp cả biên bản bàn giao); `OCR_ENGINE=fake` bị chặn ở production; tem dùng `SITE_URL` |
| LEGAL-001 (C1) | Văn bản hợp đồng đúng Luật Nhà ở 2023 Đ.163 (12 điều, template `homi-contract-v1`, bản chụp bất biến + sha256), chữ ký chủ nhà (trong app) / người thuê (cổng) / ghi nhận bản giấy kèm ảnh-PDF; `signed_at` chỉ đặt khi đủ chủ nhà + người thuê chính; chặn phát hành khi thiếu địa chỉ hai bên / diện tích; giới hạn số người ở (`ROOM_FULL`); hợp đồng mới có số ngày báo trước, hạn hoàn cọc, hình thức trả tiền; hồ sơ chủ nhà (địa chỉ) ở Cài đặt; bản in A4 + xem trước. Spec: `docs/superpowers/specs/2026-12-25-contract-legal-compliance-design.md` | Claude Code | Done (local/demo) — migration `20261228000100` đã áp lên Homi (2026-12-26) | db:validate 122/122; unit web 297 · api 105 · shared 120 · schemas 21; e2e 269/27 skip (`qa/contract-documents.spec.ts`). Không phải tư vấn pháp lý — văn bản kèm lời miễn trừ |
| LEGAL-001 (C2–C4) | Chấm dứt hợp đồng theo loại + căn cứ + báo trước (Luật Nhà ở 2023 Đ.171–172); gia hạn/đổi giá bằng phụ lục người thuê đồng ý (bỏ `renew_rental_contract`), giữ lịch sử giá thuê `prev_rents`; ghi nhận/rút đồng ý CCCD và tải dữ liệu của mình; nhắc tạm trú; checklist PCCC; cảnh báo giá điện vượt trần; ước tính thuế cho thuê (tham khảo). [LEGAL_COMPLIANCE.md](LEGAL_COMPLIANCE.md) | Claude Code | Done (local/demo) — migration `20261228000200`, `20261228000300` đã áp lên Homi (2026-12-26) | db:validate 144/144; unit web 310 · api 126 · shared 135 · schemas 23; e2e 293 pass/27 skip, 2 lỗi do test tìm câu chữ cũ, sửa test rồi chạy lại file đó đạt. Review độc lập: 7 lỗi Important đã sửa, mỗi lỗi có kiểm tra fail trước. Không phải tư vấn pháp lý |
| AI-BRIEF-001 | Bản tin sáng ở Tổng quan: chỉ tạo khi bấm; AI viết từ số liệu đã tính sẵn, không gửi tên người thuê; có con số không khớp dữ liệu → dùng bản mẫu; demo/không có AI/hết lượt/STAFF → bản mẫu | Claude Code | Done (demo) — **chưa thử với AI thật** | unit `morning-brief`, `brief-actions`; e2e `qa/new-services.spec.ts` |
| VACANCY-001 | Link công khai phòng trống `/xem-phong/<slug>` (tắt mặc định, noindex) + khách đặt lịch xem; giới hạn chống spam; dữ liệu khách xóa sau 180 ngày (cron); chủ nhà bị khóa → link đóng | Claude Code | Done (local/demo) — migration `20261229000100` đã áp lên Homi (2026-12-26) | db:validate (7 kiểm tra), api `vacancy`, e2e `qa/new-services.spec.ts` |
| UX-002 | Redesign web + mobile ("trang tạp chí thiết kế"): Be Vietnam Pro + JetBrains Mono, plate/hairline, radius 0–2, trang "Cuối tháng" theo 4 việc chính, dấu xác nhận (Seal) chỉ cho dữ kiện hệ thống xác minh | Claude Code | Done (demo) — chủ dự án vẫn thấy "quá AI" → thay bằng UX-004 | tsc, eslint, brand:check, e2e qa 6/6, review ảnh chụp |

## 3. Task tiếp theo

| Task | Module | AI đề xuất | Dependency | Tiêu chí hoàn thành / Test bắt buộc |
|---|---|---|---|---|
| UX-004 | **Thiết kế lại web + app mobile lần 3 — "Quen như app Việt"** (brief: [design/UI_V3_BRIEF.md](design/UI_V3_BRIEF.md)) | **Claude Code** dựng (chủ dự án đổi từ Antigravity) | — | Chủ dự án duyệt ảnh chụp giai đoạn 1; checklist cấm §2.3 = 0; typecheck/lint/test/brand:check/build:web/e2e pass |
| UX-005 | **Đổi tên Homi + logo "H" + màu teal; lớp chuyển động (Motion) web + app** — token `packages/config/src/motion-tokens.ts`, quy tắc BRAND_GUIDELINE §10, playground `/design/motion` | **Claude Code** (3 agent con: owner web, public/portal web, mobile) | REVIEW (chờ chủ dự án xem) | typecheck/lint/brand:check/unit/e2e (gồm test giảm chuyển động) pass; quay video 8 hiệu ứng; chủ dự án duyệt |
| QA-004 | Thử trên DB thật các luồng mới (đã áp migration 2026-12-16): ghép giao dịch SePay, gia hạn, khóa nhân viên/chủ nhà, yêu cầu của người thuê, đánh giá sửa chữa | Claude Code | — | luồng ghi lưu đúng; RLS chặn chủ nhà khác |
| INFRA-001 | Tạo Supabase project (hoặc cài Docker), điền `.env.local` | **Chủ dự án** | — | `supabase db push` lên môi trường dev (cần phê duyệt) |
| DB-006 | Chạy `supabase test db` (pgTAP) + `supabase gen types`, đối chiếu `packages/types` | Claude Code | INFRA-001 | pgTAP pass; diff types = 0 |
| QA-002 | Chạy lại bộ QA ở `DATA_MODE=supabase`: tạo khu nhà → phòng (kể cả trùng mã) → người thuê → hợp đồng → chỉ số → hóa đơn → thanh toán | Claude Code + ChatGPT/Codex (review) | DB-006 | dữ liệu lưu đúng; cách ly chủ nhà trên DB thật |
| QA-003 | Thêm danh tính STAFF vào demo, test phân quyền theo tòa nhà trên UI | Antigravity | — | e2e STAFF pass |
| PAY-002 | Webhook SePay sandbox: xác minh header/payload theo tài liệu SePay | Claude Code | INFRA-001 | test webhook trùng/thiếu/thừa tiền |
| MOB-002 | Test thiết bị thật (Expo Go/dev build): camera QR, ảnh, `Intl` trên Hermes; icon & splash thương hiệu | Antigravity | — | checklist thiết bị pass |
| AI-002 | Chạy thật Trợ lý AI với `ANTHROPIC_API_KEY`, bộ eval 20–50 câu (cả câu tấn công prompt injection), lưu hội thoại vào `ai_conversations` | Claude Code | `ANTHROPIC_API_KEY`, INFRA-001 | eval đạt, test cách ly chủ nhà |
| OCR-001 | OCR chỉ số điện nước (gợi ý + xác nhận người dùng) | Claude Code | AI-001 | bộ ảnh đánh giá ≥ 85% |
| A11Y-001 | axe (@axe-core/playwright) + Lighthouse | Claude Code | — | **axe xong**: `qa/a11y.spec.ts` 17 trang × 2 khổ, 0 vi phạm serious/critical (bản build demo); ⬜ Lighthouse chưa chạy |
| PERF-002 | Chạy k6 trên **staging** (không phải production), viết PERFORMANCE_ARCHITECTURE.md + LOAD_TEST_REPORT.md (ghi cả lần fail) | Claude Code | INFRA-001, staging | báo cáo số liệu thật |
| UX-003 | Nút xác nhận chỉ số cho STAFF (phần luồng mời đã xong ở STEP2-001) | Antigravity / Claude Code | INFRA-001 | e2e STAFF |
| PERF-003 | Next 16 báo "uncached data during prerendering or a navigation" (blocking-prerender-dynamic) ở route con như `/dashboard/rooms/[id]`, `/portal/contract`, `/portal/invoices/[id]`: chỉ có `loading.tsx` ở cấp `/dashboard`, `/portal`, `/admin` → thêm `loading.tsx`/`<Suspense>` cho segment con | Claude Code | — | dev log không còn cảnh báo; điều hướng hiện fallback ngay |
| MKT-001 | Quyết định có làm module Marketplace (tìm phòng công khai) — chưa có trong schema | **Chủ dự án quyết định** | — | — |
| GIT-001 | `git init` + đẩy lên GitHub; xóa repo lồng `frontend/mobile/.git` do create-expo-app tạo | **Chủ dự án phê duyệt** | — | repo sạch, CI chạy |

### TASK UX-004: Thiết kế lại giao diện web + app mobile — "Quen như app Việt"
**Module:** Web UI (`frontend/web`) + Mobile UI (`frontend/mobile`)  **AI phụ trách:** Claude Code (chủ dự án đổi từ Antigravity, 2026-12-08)
**Trạng thái:** REVIEW (chờ chủ dự án xem)   **Priority:** P1
**Dependency:** —
#### Mô tả
Chủ dự án thấy giao diện hiện tại "quá AI": chữ in hoa giãn cách, trang trí lạ (con dấu, dấu góc), trống trải xám nhạt,
bố cục như template. Làm lại theo hướng app quản lý quen thuộc với người Việt (icon có chữ, màu ấm từ bảng màu đã duyệt,
chữ to, nút rõ; web có sơ đồ phòng theo tầng; app người thuê thấy ngay tiền tháng này và nút trả bằng QR). Chi tiết đầy đủ: [design/UI_V3_BRIEF.md](design/UI_V3_BRIEF.md).
#### File được phép chỉnh sửa
Theo brief §4 (= AGENTS.md §2.2). Không sửa `lib/server/**`, `lib/data.ts`, `lib/page.ts`, `lib/payments.ts`, `proxy.ts`,
`app/api/**`, `packages/{types,schemas,shared}`, `backend/api`, `backend/supabase/**`, mobile `src/{services,providers,lib}/**`.
#### Tiêu chí hoàn thành
Brief §6. Giai đoạn 1 (nền tảng + trang chủ chủ nhà trên web; theme + trang chủ người thuê + màn Thanh toán trên mobile) dừng chờ chủ dự án duyệt ảnh chụp trước khi làm tiếp. Giai đoạn 2–4: brief §5.
#### Test bắt buộc
`npm run typecheck` · `npm run lint -w frontend/web` · `npm test` (PowerShell) · `npm run brand:check` · `npm run build:web` ·
Playwright `frontend/web/tests/e2e` · `npx expo export -p android` (frontend/mobile) · ảnh chụp web 1440×900 + 390×844 vào `frontend/web/.impeccable/review/v3/`, mobile 390×844 vào `frontend/mobile/.impeccable/review/v3/` · thử Expo Go trên máy thật ở giai đoạn 4.

## 4. Lock table (file đang được xử lý)

| File / thư mục | AI | Task | Từ |
|---|---|---|---|
| _(trống — không có task đang chạy)_ | | | |

## 5. Ghi chú bàn giao

- **Antigravity:** UI web/mobile đã được Claude Code dựng sẵn để khởi động dự án; từ nay Antigravity sở hữu `frontend/web` (pages/components)
  và `frontend/mobile` theo AGENTS.md. Màu chỉ lấy từ token — chạy `npm run brand:check` trước khi bàn giao.
- **ChatGPT/Codex:** ưu tiên review `backend/supabase/migrations` (RLS, hàm `security definer`) và `backend/api/src/server/sepay.ts`.
- **Vitest trên Windows:** chạy từ PowerShell (Git Bash làm hỏng runner). Không chạy `npm run lint` ở root: lint mobile (`expo lint`) sẽ tự cài
  `eslint-config-expo` — cần cài có chủ đích trước.

## 6. Lịch sử cập nhật

| Ngày | Người cập nhật | Thay đổi |
|---|---|---|
| 2026-12-07 | Claude Code | Khởi tạo monorepo, web, mobile, DB, tài liệu, brand, QA lượt #1 |
| 2026-12-08 | Claude Code | Hiệu năng/quan sát (PERF-001), red team (SEC-001), redesign giao diện web + mobile (UX-002) |
| 2026-12-08 | Claude Code | Tạo TASK UX-004 (thiết kế lại web + app mobile lần 3, giao Antigravity) + brief docs/design/UI_V3_BRIEF.md |
| 2026-12-08 | Claude Code | UX-004 dựng xong web + mobile (UI v3): typecheck 0 lỗi, 150 unit test, 120/120 e2e (bản build), lint, brand:check, build:web, bundle Android; ảnh chụp ở `frontend/web/.impeccable/review/v3/`, `frontend/mobile/.impeccable/review/v3/` |
| 2026-12-09 | Claude Code | Tách cấu trúc thư mục: `frontend/` (web, mobile) · `backend/` (api, supabase) · `packages/` dùng chung; cập nhật đường dẫn trong code, script, tài liệu, skill. typecheck 0 lỗi, 150 unit test, db:validate 40/40, brand:check, build:web, bundle iOS, 120/120 e2e |
| 2026-12-09 | Claude Code | UX-005: đổi tên Homi (logo "H", teal), lớp chuyển động web + app, playground `/design/motion`, công tắc "Giảm hiệu ứng chuyển động". typecheck 0 lỗi, 180 unit test, db:validate 40/40, brand:check, lint web, build:web, bundle iOS/Android, e2e 135/135 (+1 skip) gồm 8 test chuyển động + 5 ảnh chụp đối chiếu; video 8 hiệu ứng ở `frontend/web/.impeccable/review/motion/` |
| 2026-12-12 | Claude Code | Đợt 1 (UI-005) + đợt 2 (STEP2-001) + axe (A11Y-001). typecheck 0 lỗi, lint 0, brand:check, unit 236/236 (web 155, api 33, schemas 7, shared 41), e2e bản build demo 175 passed / 7 skipped / 0 failed (gồm 34 lượt axe); cập nhật ảnh chụp đối chiếu logo (logo đổi từ commit thiết kế) |
| 2026-12-16 | Claude Code | UI-006 Lofi Chill v3, UI-007, WIRE-001, OWNER-OPS-001, PORTAL-ADMIN-001, RENAME-001 (+9 migration, đã áp lên project Homi sau khi chủ dự án đồng ý; Vercel build 409968c thành công). typecheck 0 lỗi, lint web 0, brand:check, unit 361/361 (web 236, api 57, schemas 8, shared 60), db:validate 80/80, e2e bản build demo 220 passed / 26 skipped / 0 failed (gồm axe); pgTAP chưa chạy |
| 2026-12-19 | Claude Code | AUDIT-001 (+2 migration, đã áp lên project Homi sau khi chủ dự án đồng ý; kiểm tra remote: hàm `private.webhook_event_unapplied` không cấp cho anon, policy webhook chỉ OWNER/MANAGER, `save_bank_account` có `BANK_ACCOUNT_TAKEN`). typecheck 0 lỗi, lint web 0, brand:check, unit 387/387 (web 237, api 64, schemas 8, shared 78), db:validate 86/86, e2e bản build demo 228 passed / 27 skipped / 1 lỗi chập chờn (tenant mobile, chạy lại 3 lần đạt 12/12), 76 ảnh Visual QA; pgTAP, k6 chưa chạy |
