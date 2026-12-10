# Homi — Quản lý nhà trọ (trước đây: SmartHost AI)

**Smart Rental Management System** — nền tảng SaaS quản lý nhà trọ thông minh gồm Website và Mobile App dùng chung
một backend Supabase. Chủ nhà quản lý khu trọ, tòa nhà, phòng, người thuê, hợp đồng, điện nước, dịch vụ, hóa đơn,
thanh toán VietQR/SePay, sửa chữa, nhân viên, báo cáo; người thuê xem hóa đơn, thanh toán QR, gửi yêu cầu sửa chữa.

Vai trò: `SUPER_ADMIN` · `OWNER` · `MANAGER` · `STAFF` · `TENANT`.

## Cấu trúc monorepo
```
frontend/                 ── GIAO DIỆN ──
  web/                    Next.js 16 (App Router) — landing, /dashboard, /portal, /admin
                          (kèm Server Actions + route webhook/cron trong src/app/api — chạy phía server)
  mobile/                 Expo SDK 58 + Expo Router (routes trong src/app) — app iOS/Android
backend/                  ── MÁY CHỦ & DỮ LIỆU ──
  api/                    @smarthost/api-client: đọc dữ liệu, mutations, xử lý webhook SePay
  supabase/               Database: migrations, RLS, hàm SQL, seed, test pgTAP, edge functions
packages/                 ── DÙNG CHUNG cho cả hai ──
  config/                 tsconfig dùng chung + design tokens
  types/                  kiểu 29 bảng, view models, SmartHostDataSource, ActionResult
  schemas/                Zod input schemas
  shared/                 tiền, ngày, nhãn trạng thái, phân quyền, VietQR, tính hóa đơn
scripts/                  validate-migrations.mjs (kiểm tra migration bằng PGlite, không cần Docker)
docs/                     tài liệu dự án (xem bên dưới)
```

## Yêu cầu
- Node.js ≥ 20.19 (khuyến nghị ≥ 22.22 — một số dev dependency như jsdom/undici yêu cầu; máy hiện tại 22.17 chỉ báo cảnh báo).
- npm 10 (dự án dùng npm workspaces, không dùng pnpm).
- Tùy chọn: Supabase project (Cloud) hoặc Docker + Supabase CLI (`npx supabase`) cho DB local; Expo Go / emulator cho mobile.

## Cài đặt nhanh (chế độ demo, không cần Supabase)
```bash
npm install
cp frontend/web/.env.example frontend/web/.env.local        # đặt NEXT_PUBLIC_DATA_MODE=demo
cp frontend/mobile/.env.example frontend/mobile/.env        # đặt EXPO_PUBLIC_DATA_MODE=demo
npm run dev:web      # http://localhost:3000
npm run dev:mobile   # Expo dev server
```
Ở chế độ demo, mọi màn hình hiển thị banner **"Dữ liệu mẫu"**, dữ liệu là mẫu tất định và mọi thao tác ghi bị từ chối
(`DEMO_READ_ONLY`). Không bật demo ở production.

## Kết nối Supabase
1. Tạo project Supabase; lấy URL, publishable key, secret key.
2. Điền `frontend/web/.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`,
   `SEPAY_WEBHOOK_API_KEY`, `CRON_SECRET`, `ID_NUMBER_HMAC_KEY`, `NEXT_PUBLIC_DATA_MODE=supabase`) và `frontend/mobile/.env`.
3. Kiểm tra migration offline: `npm run db:validate`.
4. Áp dụng migration: `npm run supabase -- link` rồi `npm run supabase -- db push` (**cần phê duyệt** với môi trường thật — xem AGENTS.md).
5. Cấu hình webhook SePay trỏ tới `https://<domain>/api/webhooks/sepay` với API key (xác minh với tài liệu SePay).

## Scripts (chạy ở root)
| Lệnh | Việc |
|---|---|
| `npm run dev:web` / `npm run dev:mobile` | Chạy web / mobile |
| `npm run build:web` | Build production web |
| `npm run typecheck` | Kiểm tra TypeScript mọi workspace |
| `npm run lint` | ESLint |
| `npm test` | Unit test (Vitest) |
| `npm run db:validate` | Chạy toàn bộ migration trên PGlite + kiểm tra RLS cơ bản |
| `npm run format` | Prettier |

> Windows: nếu `npx vitest` trong Git Bash báo `Cannot read properties of undefined (reading 'config')`, chạy từ PowerShell
> (lỗi do khác chữ hoa/thường ký tự ổ đĩa giữa các shell).

## Tài liệu
[SRS](docs/SRS.md) · [Kiến trúc](docs/ARCHITECTURE.md) · [Thiết kế CSDL](docs/DATABASE_DESIGN.md) · [ERD](docs/ERD.md) ·
[API](docs/API_SPECIFICATION.md) · [Bảo mật](docs/SECURITY.md) · [UI/UX](docs/UI_UX_GUIDELINE.md) ·
[Tiến độ](docs/DEVELOPMENT_STATUS.md) · [Lộ trình](docs/ROADMAP.md) · [ADR](docs/adr/) ·
[Quy tắc phối hợp AI](AGENTS.md) · [Hướng dẫn Claude Code](CLAUDE.md)

## 5 mức trạng thái chức năng
| Mức | Ý nghĩa |
|---|---|
| UI implemented | Màn hình hiển thị được (có thể chỉ với dữ liệu demo) |
| Backend implemented | Server action / mutation / DB function có validate + phân quyền + unit test |
| Database connected | Chạy trên Supabase thật với RLS |
| Integration tested | Luồng end-to-end đã kiểm thử (E2E / pgTAP / webhook) |
| Production ready | Đã audit bảo mật, hiệu năng, có monitoring và backup |
Không tuyên bố một tính năng hoàn thành chỉ vì giao diện đã có.
