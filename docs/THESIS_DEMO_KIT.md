# THESIS_DEMO_KIT — Homi

> Bộ tài liệu chuẩn bị bảo vệ đồ án: kiến trúc, phân quyền, luồng nghiệp vụ chính, số liệu kiểm thử **chạy thật** từ repo,
> kịch bản thuyết trình 5 phút và câu hỏi phản biện kèm cách trả lời bám sát code. Cập nhật: 2026-12-18, nhánh `feat/homi-redesign`.

## 1. Kiến trúc tổng thể

```mermaid
flowchart LR
  subgraph Client["Người dùng"]
    W["Website Next.js 16<br/>Chủ nhà · Quản lý · Nhân viên<br/>Cổng người thuê · Admin"]
    M["App Expo (người thuê)<br/>VietQR · quét QR phòng · sửa chữa"]
  end
  subgraph Vercel["Vercel (Node.js, Fluid Compute)"]
    SA["Server Actions<br/>guardedAction: phiên → quyền → Zod → demo?"]
    RH["Route Handlers<br/>/api/webhooks/sepay · /api/cron/mark-overdue<br/>/api/ai/chat · /api/health"]
  end
  subgraph Supabase["Supabase (Postgres 17, Singapore)"]
    AUTH["Auth"]
    DB[("34 bảng · RLS mọi bảng<br/>owner_id = khóa cách ly")]
    FN["Hàm SECURITY DEFINER<br/>apply_payment_core · create_invoice_with_items<br/>match_webhook_event · renew/terminate"]
    ST["Storage (bucket private)<br/>ảnh đồng hồ · CCCD · hồ sơ xác minh"]
    RT["Realtime (invoices)"]
  end
  SEPAY["SePay<br/>(biến động số dư)"]
  AI["Gemini / Claude<br/>(tool chỉ đọc)"]
  W --> SA & RH
  M -->|publishable key + RLS| DB
  SA -->|client theo phiên| DB
  SA --> FN
  RH -->|secret client, tự lọc owner_id| FN
  SEPAY -->|webhook API key| RH
  RH --> AI
  DB --- FN
  RT -.->|trạng thái hóa đơn| W & M
```

**Monorepo (npm workspaces):** `frontend/{web,mobile}` · `backend/{api,supabase}` · `packages/{types,schemas,shared,config}`.
`packages/types` là hợp đồng dữ liệu; công thức tính tiền **chỉ** ở `packages/shared/src/billing.ts`; đọc qua
`SmartHostDataSource` (Supabase hoặc Demo), ghi qua `mutations.*` + Server Actions.

## 2. Phân quyền (RBAC + RLS)

```mermaid
flowchart TB
  SA["SUPER_ADMIN<br/>admin.view · admin.manage"]
  O["OWNER<br/>toàn quyền trên owner_id của mình"]
  MG["MANAGER<br/>như OWNER, trừ nhân viên · gói · cài đặt"]
  ST["STAFF<br/>ghi chỉ số · sửa chữa · xem phòng/khách<br/>CHỈ khu được phân công"]
  T["TENANT<br/>portal.view: chỉ hợp đồng/hóa đơn của mình"]
  O -->|mời qua employees| MG
  O -->|mời + employee_assignments| ST
  O -->|tenants.user_id + contract_tenants| T
  SA -.->|duyệt xác minh, khóa chủ nhà,<br/>gói dịch vụ, theo dõi hệ thống| O
```

| Lớp | Cơ chế | Ở đâu |
|---|---|---|
| UI | Ẩn/hiện theo capability (chỉ trải nghiệm) | `packages/shared/src/permissions.ts` |
| Server | `guardedAction`: phiên → capability → Zod → chặn demo; `ownerId` luôn lấy từ phiên | `frontend/web/src/lib/server/action.ts` |
| Database | RLS mọi bảng: `private.has_owner_access`, `can_access_property`, `can_access_room` (kiểm tra chủ nhà bị khóa, nhân viên `active`) | `backend/supabase/migrations/*rls*`, `20261216000700_owner_account_lock.sql` |
| Tiền | Client **không** ghi được `paid_amount`, `payments`, `payment_webhook_events`; chỉ qua hàm definer | `20261216000100_payment_manual_matching.sql`, `20261218000100_billing_integrity.sql` |

## 3. Luồng nghiệp vụ chính

### 3.1 Ghi chỉ số → lập hóa đơn → phát hành

```mermaid
sequenceDiagram
  actor CN as Chủ nhà / Quản lý
  participant UI as Web (Điện nước, Hóa đơn)
  participant SA as Server Action
  participant SH as shared/billing.ts
  participant DB as Postgres (RLS)
  CN->>UI: Nhập chỉ số (Enter → phòng kế), cảnh báo bất thường
  UI->>SA: upsertUtilityReadingAction
  SA->>DB: upsert utility_readings (chặn nếu đã nằm trong hóa đơn chưa hủy)
  CN->>UI: "Lập hóa đơn tháng"
  SA->>DB: đọc hợp đồng active/terminated còn hiệu lực trong kỳ, chỉ số, bảng giá, dịch vụ
  SA->>SH: calcProratedRent · calcConsumption · calcUtilityCost (bậc thang) · roundVND
  SA->>DB: rpc create_invoice_with_items (idempotent theo hợp đồng + kỳ, số nguyên bigint)
  CN->>UI: "Phát hành"
  SA->>DB: rpc issue_invoice(hạn = hôm nay + payment_due_days của hợp đồng)
  DB-->>DB: notify người thuê · hóa đơn 0 đ → "Đã thanh toán"
```

### 3.2 Người thuê chuyển khoản VietQR → SePay → tự gạch nợ

```mermaid
sequenceDiagram
  actor NT as Người thuê
  participant App as App / Cổng người thuê
  participant Bank as Ngân hàng
  participant SP as SePay
  participant WH as /api/webhooks/sepay
  participant DB as Postgres
  App->>NT: VietQR (nền trắng) + nội dung = mã SHxxxxxxxx
  NT->>Bank: Quét QR, chuyển tiền
  Bank->>SP: Biến động số dư
  SP->>WH: POST (Authorization: Apikey …)
  WH->>WH: so khóa hằng thời gian · giới hạn tốc độ · ≤ 64 KB · Zod
  WH->>DB: insert payment_webhook_events ON CONFLICT (provider, provider_event_id) DO NOTHING
  WH->>DB: tìm chủ theo số tài khoản (+ gateway) · đọc mã thanh toán (token đứng riêng)
  WH->>DB: rpc apply_payment (service role) → apply_payment_core
  DB-->>DB: khóa hóa đơn FOR UPDATE · trừ tối đa phần còn nợ · trạng thái · thông báo
  DB-->>App: Realtime: hóa đơn "Đã thanh toán"
```

### 3.3 Giao dịch không khớp → ghép tay / đảo / phần dư

```mermaid
sequenceDiagram
  actor CN as Chủ nhà / Quản lý
  participant Q as Thu tiền › Cần ghép tay
  participant DB as Postgres
  Q->>DB: listPaymentMatchQueue: phần CHƯA áp dụng = số tiền − Σ khoản thu xác nhận
  CN->>Q: Chọn hóa đơn gợi ý → "Ghép hóa đơn"
  Q->>DB: rpc match_webhook_event(sự kiện, hóa đơn, ghi chú)
  DB-->>DB: khóa sự kiện · cùng chủ nhà · áp dụng phần chưa dùng qua apply_payment_core · audit_logs
  alt Ghép nhầm
    CN->>DB: reverse_payment(lý do) → hóa đơn tính lại, sự kiện về "manual"
  else Chuyển dư
    CN->>DB: ghép phần dư sang hóa đơn khác, hoặc dismiss (đã trả lại tiền mặt)
  end
```

### 3.4 Hợp đồng: tạo → gia hạn → thanh lý

```mermaid
sequenceDiagram
  actor CN as Chủ nhà
  participant DB as Postgres
  CN->>DB: create_rental_contract (phòng trống, không chồng thời gian) → phòng "Đang ở"
  CN->>DB: propose_contract_amendment(ngày kết thúc mới, giá mới?) → người thuê đồng ý trong cổng hoặc chủ ghi nhận bản giấy · audit
  CN->>DB: terminate_rental_contract(ngày trả phòng) → end_date = ngày trả, phòng "Trống"
  CN->>DB: lập hóa đơn tháng cuối (tiền phòng theo ngày + chỉ số cuối) — hợp đồng đã thanh lý vẫn lập được
```

## 4. Số liệu kiểm thử (chạy thật trên repo)

Chạy ngày 2026-12-18/19 trên nhánh `feat/homi-redesign` (Windows, Node, bản build demo `next build` + `next start`).

| Hạng mục | Lệnh | Kết quả |
|---|---|---|
| Kiểu TypeScript (strict, mọi workspace) | `npm run typecheck` | 0 lỗi |
| Lint web | `npm run lint -w @smarthost/web` | 0 lỗi |
| Màu thương hiệu (cấm hex ngoài token) | `npm run brand:check` | Đạt |
| Unit test (Vitest) | `npm test` | **387/387** đạt — web 237 (20 file), api-client 64 (6), shared 78 (8), schemas 8 (1) |
| Migration + hàm SQL (PGlite, Postgres thật trong WASM) | `npm run db:validate` | **86/86** kiểm tra đạt (RLS, cách ly chủ nhà, thanh toán, đối soát, hợp đồng) |
| E2E (Playwright, desktop Chrome + Pixel 7) | `npx playwright test --workers=2` | **228 đạt · 27 bỏ qua · 1 lỗi chập chờn**; test lỗi (hành trình người thuê, mobile) chạy lại riêng 3 lần: 12/12 đạt |
| Khả năng tiếp cận (axe-core, WCAG 2 A/AA) | trong bộ e2e | 18 trang (mọi vai trò) + 3 trang ở giao diện tối, cả desktop và mobile: 0 vi phạm mức serious/critical |
| Visual QA | Playwright chụp 19 màn × 2 kích thước × sáng/tối | 76 ảnh, xem từng ảnh; console: 0 lỗi (trừ 4 lỗi 404 có chủ đích ở trang 404) |

Chưa chạy: **pgTAP** (`backend/supabase/tests`, cần Docker — logic tương ứng đã kiểm bằng PGlite), **k6** tải
(không chạy thử tải lên production khi chưa được phép). 27 test bỏ qua là các test chỉ dành cho một kích thước màn hình
(luồng thao tác dài và snapshot chuyển động chỉ chạy trên desktop, bố cục điện thoại chỉ chạy trên mobile).

## 5. Kịch bản thuyết trình 5 phút

| Thời gian | Nói | Thao tác demo (bản demo hoặc Supabase) |
|---|---|---|
| 0:00–0:40 | Vấn đề: chủ trọ nhỏ ghi sổ tay + Zalo, cuối tháng tính điện nước, đối soát chuyển khoản thủ công, dễ sai. Homi: SaaS đa chủ nhà, web + app. | Landing (nền Lofi, sơ đồ phòng mẫu) |
| 0:40–1:30 | Kiến trúc: Next.js + Supabase, RLS theo `owner_id`, hàm định nghĩa nghiệp vụ trong DB, công thức tiền một nơi. | Slide sơ đồ §1–§2 |
| 1:30–2:30 | Cuối tháng: bảng điện nước (Enter sang phòng kế, cảnh báo bất thường) → "Lập hóa đơn tháng" → phát hành. | Đăng nhập "Chủ nhà" → Điện nước → Hóa đơn |
| 2:30–3:20 | Thu tiền: VietQR nền trắng, SePay tự gạch nợ, giao dịch sai nội dung → ghép tay, đảo được, phần dư không mất. | Hóa đơn → VietQR; Thu tiền → Cần ghép tay |
| 3:20–4:00 | Người thuê: cổng/app thấy tiền tháng này, trạng thái realtime, gửi sửa chữa, yêu cầu gia hạn. | Đổi vai "Người thuê" trên banner |
| 4:00–4:30 | An toàn: 5 vai trò, nhân viên theo phân công, chủ nhà bị khóa mất quyền ngay, red-team 21 phát hiện + kiểm toán sâu. | DEEP_AUDIT.md, VULNERABILITY_REGISTER.md |
| 4:30–5:00 | Kết quả kiểm thử (§4), hạn chế & hướng phát triển (quyết toán cọc, giới hạn MANAGER theo khu, k6 trên staging). | Slide số liệu |

Mẹo trình chiếu: dùng chế độ sáng, 1440×900, phóng 110%; nếu mạng yếu dùng bản demo (`DATA_MODE=demo`, có banner "Dữ liệu mẫu").

## 6. 10 câu hỏi phản biện và cách trả lời

1. **Làm sao chủ nhà A không xem được dữ liệu chủ nhà B?** — Ba lớp: UI chỉ gating; server action lấy `ownerId` từ phiên,
   không từ input (`lib/server/action.ts`); RLS trên mọi bảng với `private.has_owner_access(owner_id, …)`, và khóa ngoại ghép
   `(owner_id, x_id)` nên không thể gắn bản ghi chéo chủ. Kiểm chứng: `npm run db:validate` có các ca "owner B không thấy/không ghép được của A".
2. **Tiền có bị tính lệch do số thực không?** — Tiền là `bigint` VND; mọi phép nhân ở `billing.ts` đi qua `roundVND` từng dòng;
   SQL chỉ cộng và ép `::bigint` (số lẻ bị từ chối — ca "fractional money is rejected"). Không có công thức tiền thứ hai trong SQL.
3. **Nếu SePay gửi trùng webhook thì sao?** — `unique (provider, provider_event_id)` + `insert … on conflict do nothing`;
   `apply_payment_core` idempotent theo (sự kiện, hóa đơn) và khóa hóa đơn `FOR UPDATE`; có index một-khoản-thu-mỗi-sự-kiện-hóa-đơn.
4. **Khách chuyển sai nội dung / chuyển dư?** — Sự kiện vào hàng "Cần ghép tay"; chủ nhà ghép, đảo (`reverse_payment` đưa sự
   kiện về hàng chờ), phần dư hiển thị riêng và ghép sang hóa đơn khác hoặc đánh dấu đã trả lại (`20261218000100`).
5. **Frontend có tự xác nhận thanh toán được không?** — Không: client không có quyền ghi `payments`/`paid_amount`/sự kiện;
   `apply_payment` từ client không được truyền sự kiện webhook; lõi `private.apply_payment_core` bị thu hồi khỏi mọi vai trò API.
6. **Quá hạn được xác định thế nào, múi giờ?** — Ngày nghiệp vụ Asia/Ho_Chi_Minh (`private.today_vn()` / `todayVN()`); job
   cron `mark_overdue_invoices` và hàm hiển thị `displayInvoiceStatus` dùng cùng quy tắc, nên badge đúng ngay cả trước khi job chạy.
7. **Thanh lý giữa tháng thì tháng cuối tính sao?** — `terminate_rental_contract` đặt `end_date` = ngày trả phòng; hóa đơn tháng
   cuối vẫn lập được cho hợp đồng đã thanh lý trong thời hạn; tiền phòng theo ngày `calcProratedRent` (ví dụ 15/30 ngày = 1.500.000 đ).
8. **CCCD lưu thế nào?** — Chỉ `id_number_hash` (HMAC-SHA256, khóa server) + 4 số cuối, cần `id_consent_at`; ảnh ở bucket
   private, xem qua signed URL 60 giây sau khi kiểm chủ sở hữu.
9. **AI có làm lộ dữ liệu hoặc tự sửa dữ liệu không?** — 10 tool **chỉ đọc**, chạy bằng client RLS của chính người hỏi
   (chủ nhà 6, người thuê 4), không có tool ghi; giới hạn 30 lượt/10 phút; log chỉ metadata; có test prompt injection.
10. **Hệ thống chịu tải bao nhiêu? Đã kiểm thử những gì?** — Trả lời trung thực: có bộ k6 (`tests/load/`) nhưng **chưa chạy
    trên staging**, nên không tuyên bố con số người dùng đồng thời. Đã có: unit, PGlite cho toàn bộ migration, Playwright
    theo vai trò + axe, red-team local (§4). pgTAP viết sẵn nhưng chưa chạy vì máy không có Docker.

**Câu hỏi dự phòng:** Vì sao MANAGER thấy mọi khu? — Quyết định nghiệp vụ: quản lý thay mặt chủ nhà vận hành; giới hạn theo
khu áp cho STAFF (`employee_assignments`). Mở rộng giới hạn MANAGER là thay đổi RLS đã ghi trong DEEP_AUDIT §6.
