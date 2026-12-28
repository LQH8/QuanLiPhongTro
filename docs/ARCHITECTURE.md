# ARCHITECTURE — Homi

> Phiên bản 2.0 · 2026-12-07 · Quyết định kiến trúc chính thức. Thay đổi phải kèm ADR trong `docs/adr/`.

## 1. Tổng quan

```
 ┌──────────── Clients ────────────┐
 │ Website (Next.js 16)            │   Mobile App (Expo SDK 58, React Native)
 │  Landing · Dashboard · Portal · │    Người thuê: hóa đơn, QR, sửa chữa, thông báo
 │  Admin                          │
 └───────────────┬─────────────────┘                 │
                 │  Server Components / Server Actions│  supabase-js (session của người dùng)
                 ▼                                    ▼
        ┌──────────────── packages/* (TypeScript dùng chung) ────────────────┐
        │ types · schemas (Zod) · shared (tiền, ngày, VietQR, billing, quyền) │
        │ api-client: SmartHostDataSource (Demo | Supabase) + mutations        │
        └───────────────────────────────┬────────────────────────────────────┘
                                        ▼
        ┌──────── Supabase ────────┐      ┌──── Dịch vụ ngoài ────┐
        │ Postgres + RLS + DB funcs│      │ SePay webhook          │
        │ Auth · Storage (private) │      │ Anthropic API (AI)     │
        │ Realtime (khi cần)       │      │ OCR engine             │
        └──────────────────────────┘      └────────────────────────┘
```

## 2. Stack
| Lớp | Công nghệ (phiên bản theo `package-lock.json`) |
|---|---|
| Web | Next.js 16.5 (App Router, `cacheComponents`), React 19.3, TypeScript 6, Tailwind CSS 4, shadcn-style components trên `radix-ui`, Lucide, React Hook Form + Zod 4, Recharts, Sonner |
| Mobile | Expo SDK 58, React Native 0.88, Expo Router (routes trong `frontend/mobile/src/app`), TanStack Query, React Hook Form + Zod, lucide-react-native, react-native-svg, expo-camera, expo-secure-store |
| Backend | Supabase: Postgres, Auth, Storage, RLS, Database Functions (PL/pgSQL), Realtime khi cần |
| Dev | npm workspaces, ESLint, Prettier, Vitest 5, Playwright, PGlite (kiểm tra migration không cần Docker) |

> Next.js 16 và Expo 58 có breaking changes: đọc `frontend/web/AGENTS.md` (tài liệu trong `node_modules/next/dist/docs/`)
> và `frontend/mobile/AGENTS.md` (docs.expo.dev theo phiên bản) trước khi dùng API.

## 3. Cấu trúc monorepo
```
smarthost-ai/
├── frontend/                # GIAO DIỆN
│   ├── web/                 # Next.js — src/app (routes), src/components, src/modules, src/lib, src/hooks
│   │                        #   (Server Actions + src/app/api webhook/cron chạy phía server của Next.js)
│   └── mobile/              # Expo — src/app (routes Expo Router), src/components, src/modules, src/services
├── backend/                 # MÁY CHỦ & DỮ LIỆU
│   ├── api/                 # @smarthost/api-client: DemoDataSource, SupabaseDataSource, mutations, server/ (SePay)
│   └── supabase/            # migrations/ (bảng, RLS, hàm SQL), seed.sql, tests/ (pgTAP), functions/
├── packages/                # DÙNG CHUNG frontend + backend
│   ├── config/              # tsconfig.base.json, design-tokens.ts (màu, spacing, radius, typography)
│   ├── types/               # Row types 29 bảng, enums, view models, SmartHostDataSource, ActionResult
│   ├── schemas/             # Zod input schemas (web + mobile + server)
│   └── shared/              # money, dates, status labels, permissions, payment-code, vietqr, billing
├── scripts/                 # validate-migrations.mjs (PGlite)
├── docs/                    # SRS, ARCHITECTURE, DATABASE_DESIGN, ERD, API_SPECIFICATION, SECURITY,
│                            # UI_UX_GUIDELINE, DEVELOPMENT_STATUS, ROADMAP, adr/
├── .claude/skills/          # 22 skill cho Claude Code
├── AGENTS.md  CLAUDE.md  README.md  package.json
```
**Sai khác có chủ đích so với đề bài:** routes mobile nằm ở `frontend/mobile/src/app` (quy ước của template Expo SDK 58),
không phải `frontend/mobile/app`. Package dùng chung xuất **mã nguồn TypeScript** (`exports → ./src/index.ts`), không có bước build:
Next.js biên dịch qua `transpilePackages`, Metro bundle trực tiếp.

## 4. Mô hình dữ liệu & cách ly
- Khóa cách ly: **`owner_id`** (= `profiles.id` của OWNER) trên mọi bảng nghiệp vụ. Không có bảng `organizations`.
- MANAGER/STAFF thuộc một OWNER qua `employees` (`user_id`, `role`, `status`) và phạm vi qua `employee_assignments`.
- TENANT truy cập qua `tenants.user_id` → `contract_tenants` → hợp đồng, hóa đơn, thanh toán của mình.
- RLS bật trên mọi bảng `public`; helper `security definer` đặt trong schema `private`
  (`has_owner_access`, `can_access_property`, `my_tenant_ids`, `is_super_admin`). Chi tiết: [SECURITY.md](SECURITY.md),
  [DATABASE_DESIGN.md](DATABASE_DESIGN.md).

## 5. Hợp đồng truy cập dữ liệu
- **Đọc:** `SmartHostDataSource` (`packages/types/src/data-source.ts`) — mọi màn hình web/mobile chỉ đọc qua interface này.
  - `SupabaseDataSource(client)`: client gắn session người dùng → RLS lọc dữ liệu.
  - `DemoDataSource`: dữ liệu mẫu trong bộ nhớ, chỉ đọc.
- **Ghi:** `@smarthost/api-client` `mutations.*` (validate Zod → Supabase/DB function → `ActionResult`).
  Web gọi qua Server Actions; mobile gọi trực tiếp với session người thuê. `ownerId` luôn lấy từ session phía server.
- **DATA_MODE** (`DATA_MODE` / `NEXT_PUBLIC_DATA_MODE` / `EXPO_PUBLIC_DATA_MODE`):
  - `supabase` (mặc định): dữ liệu thật.
  - `demo`: bắt buộc hiển thị banner "Dữ liệu mẫu"; mọi thao tác ghi trả `DEMO_READ_ONLY`; đăng nhập demo chọn vai trò.
    Không bật ở production.

## 6. Bản đồ route (web)
| Route | Đối tượng | Nội dung |
|---|---|---|
| `/` | Khách | Landing: hero, tính năng, lợi ích, quy trình, bảng giá, FAQ, liên hệ |
| `/login`, `/register`, `/forgot-password`, `/reset-password`, `/auth/confirm` | Khách | Supabase Auth (hoặc chọn vai trò ở chế độ demo) |
| `/dashboard` + `/properties`, `/buildings`, `/rooms`, `/rooms/[id]`, `/tenants`, `/contracts`, `/utilities`, `/invoices`, `/invoices/[id]`, `/payments`, `/maintenance`, `/employees`, `/reports`, `/ai`, `/subscription`, `/settings` | OWNER / MANAGER / STAFF | Owner Dashboard (menu ẩn theo quyền) |
| `/portal` + `/room`, `/contract`, `/invoices`, `/invoices/[id]`, `/payments`, `/utilities`, `/maintenance`, `/notifications`, `/profile` | TENANT | Tenant Portal |
| `/admin` + `/accounts`, `/owners`, `/verifications`, `/plans`, `/transactions`, `/reports`, `/audit-logs`, `/settings` | SUPER_ADMIN | Admin Portal |
| `/r/[token]` | Công khai | Landing QR phòng (thông tin tối thiểu, không lộ dữ liệu cá nhân) |
| `POST /api/webhooks/sepay` | SePay | Nhận biến động số dư |
| `GET /api/cron/generate-invoices`, `/api/cron/mark-overdue` | Cron | Bảo vệ bằng `CRON_SECRET` |

Mobile (Expo Router, tab dưới): Splash, Onboarding, Đăng nhập, Đăng ký, Trang chủ, Phòng, Hợp đồng, Hóa đơn,
Thanh toán, Lịch sử giao dịch, Quét QR, Yêu cầu sửa chữa, Thông báo, Hồ sơ.

## 7. Luồng xác thực
```
Đăng nhập (Supabase Auth) → cookie session (@supabase/ssr) / secure store (mobile)
→ proxy.ts (Next 16, thay middleware.ts) làm mới session
→ Server Component/Action: createServerClient → auth.getUser() → đọc user_roles + employees
→ SessionUser { id, roles, ownerId } → homePathFor(roles) → kiểm tra capability phía server → RLS ở DB
```

## 8. Luồng thanh toán
```
Hóa đơn issued (payment_code SH…) → QR VietQR (số tiền còn lại, nội dung = payment_code)
→ Người thuê chuyển khoản → SePay POST /api/webhooks/sepay (Authorization: Apikey … — xác minh với tài liệu SePay)
→ verifySepayAuthorization (so sánh constant-time) → validate body (sepayWebhookSchema)
→ INSERT payment_webhook_events ON CONFLICT (provider, provider_event_id) DO NOTHING
→ chỉ transferType = "in" → extractPaymentCode(content) → apply_payment() (khóa FOR UPDATE, idempotent)
→ cập nhật invoices.paid_amount/status, match_status → phản hồi {"success": true} nhanh
```

## 9. ADR
| ADR | Quyết định | Trạng thái |
|---|---|---|
| [0001](adr/0001-shared-schema-rls.md) | Shared schema + `owner_id` + RLS | Accepted |
| [0002](adr/0002-monorepo-npm-workspaces.md) | Monorepo npm workspaces, packages xuất TS source | Accepted |
| [0003](adr/0003-data-source-demo-mode.md) | Interface `SmartHostDataSource` + chế độ demo có nhãn | Accepted |
| — | Tiền VND là `bigint` số nguyên (`*_amount`), công thức tính ở `packages/shared/src/billing.ts` | Accepted |
| — | Webhook-first: frontend không bao giờ xác nhận thanh toán | Accepted |
| — | Bản ghi tài chính không DELETE (dùng `void`/`reversed`) | Accepted |

## 10. Không được thay đổi khi chưa có ADR + phê duyệt
Framework (Next.js App Router, Expo), Supabase làm backend duy nhất (mobile không có DB riêng), mô hình cách ly
`owner_id` + RLS, cơ chế webhook thanh toán, kiểu tiền `bigint`, hợp đồng `SmartHostDataSource`.
