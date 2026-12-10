# SmartHost AI — Skill Ecosystem

22 skill dự án cho Claude Code, nằm trong `.claude/skills/<tên>/SKILL.md`. Quy ước chung, bảng điều phối
và thứ tự ưu tiên nằm trong [`CLAUDE.md`](../../CLAUDE.md) (được nạp tự động mỗi phiên).
Hợp đồng dữ liệu: `packages/types/src/database.ts` (29 bảng); tóm tắt cho skill:
[`database-architect/references/domain-model.md`](database-architect/references/domain-model.md); tài liệu: `docs/DATABASE_DESIGN.md`.
Quy ước cốt lõi: cách ly theo `owner_id`; `tenants` = người thuê phòng; vai trò `SUPER_ADMIN`/`OWNER`/`MANAGER`/`STAFF`/`TENANT`;
monorepo npm workspaces (`frontend/web`, `frontend/mobile`, `packages/*`, `backend/api`, `backend/supabase`). Quy tắc phối hợp nhiều AI: [`AGENTS.md`](../../AGENTS.md).

## Cách dùng

| Cách | Ví dụ |
|---|---|
| **Tự động** — Claude đọc `description` của mọi skill và tự nạp skill phù hợp với yêu cầu | "Làm chức năng thu tiền hóa đơn qua SePay" → payment-integration + backend-engineering + … |
| **Gọi trực tiếp** bằng slash command | `/payment-integration xử lý webhook SePay bị gửi trùng` |
| **Yêu cầu nhiều skill** trong câu lệnh | "Dùng database-architect và multi-tenant-security để thiết kế bảng `utility_readings`" |

Skill chỉ nạp phần `description` vào context cho tới khi được dùng; thân SKILL.md và `references/` chỉ được đọc khi cần.

## Danh mục

| # | Skill | Chức năng | Kích hoạt khi |
|---|---|---|---|
| 1 | `frontend-design` | Design system, layout dashboard, trạng thái UI, hiển thị VND/ngày | Thiết kế/chỉnh giao diện, màn hình mới |
| 2 | `frontend-engineering` | Kiến trúc component Next.js/React, RSC vs client, form, data fetching | Viết page/component/form |
| 3 | `backend-engineering` | Server Action, service layer, business logic, authz trong code, xử lý lỗi | Logic nghiệp vụ phía server |
| 4 | `supabase-expert` | Client `@supabase/ssr`, Auth, Storage, CLI, type gen, Edge Functions | Làm việc với nền tảng Supabase |
| 5 | `postgresql-expert` | SQL, EXPLAIN, index, transaction/locking, function/trigger | Viết SQL, tối ưu truy vấn |
| 6 | `database-architect` | Thiết kế schema, ràng buộc, quy ước đặt tên, chiến lược migration | Tạo/sửa bảng, migration |
| 7 | `saas-architecture` | Vòng đời chủ nhà, onboarding, gói/giới hạn, job nền, thông báo | Tính năng cấp nền tảng SaaS |
| 8 | `multi-tenant-security` | Cách ly chủ nhà, ma trận RBAC, RLS, storage policy, test cross-owner | Mọi bảng/endpoint có dữ liệu theo `owner_id` hoặc của người thuê |
| 9 | `cybersecurity-audit` | Audit OWASP, header/CSP, upload, session, secrets, dữ liệu cá nhân | Rà soát bảo mật, trước release |
| 10 | `api-engineering` | Hợp đồng HTTP, Route Handler, phân trang, rate limit, webhook receiver | API công khai, webhook |
| 11 | `payment-integration` | VietQR, SePay webhook, đối soát, idempotency, thanh toán thiếu/thừa | Hóa đơn & thu tiền |
| 12 | `qr-code-engineering` | Payload EMVCo/VietQR + CRC, render/in QR, QR phòng | Sinh/in/quét QR |
| 13 | `testing-automation` | Vitest, Testing Library, Playwright, pgTAP, chiến lược test | Viết/chạy test |
| 14 | `debugging-expert` | Quy trình debug có hệ thống, lỗi đặc thù Next/Supabase | Có bug, lỗi, hành vi lạ |
| 15 | `code-review` | Checklist review riêng SmartHost + thang mức độ | Review code, trước merge |
| 16 | `performance-optimization` | Web Vitals, bundle, caching, rendering | Trang chậm, tối ưu |
| 17 | `accessibility-engineering` | WCAG 2.2 AA, bàn phím, ARIA, kiểm thử axe | UI mới, form, dialog |
| 18 | `devops-deployment` | Vercel + Supabase, env, CI, deploy migration, backup, cron | Deploy, CI/CD, môi trường |
| 19 | `ai-engineering` | LLM, RAG (pgvector), tool calling, chống prompt injection, eval | Tính năng AI |
| 20 | `ocr-engineering` | OCR đồng hồ điện nước, CCCD, ảnh biên lai | Nhận dạng ảnh |
| 21 | `technical-documentation` | README, ADR, API docs, báo cáo đồ án | Viết tài liệu |
| 22 | `git-workflow` | Branch, Conventional Commits, PR, .gitignore | Commit, branch, PR |

## Tổ hợp skill thường dùng

| Nhiệm vụ | Skill được kích hoạt |
|---|---|
| Thanh toán hóa đơn | backend-engineering · payment-integration · database-architect · multi-tenant-security · qr-code-engineering · testing-automation |
| Dashboard chủ trọ / màn hình mobile | frontend-design · frontend-engineering · accessibility-engineering · performance-optimization |
| Thêm module mới (vd. hợp đồng) | database-architect → multi-tenant-security → backend-engineering → frontend-engineering → testing-automation → code-review |
| Ghi chỉ số điện nước bằng ảnh | ocr-engineering · ai-engineering · supabase-expert (storage) · multi-tenant-security · frontend-design |
| Trợ lý AI cho chủ trọ | ai-engineering · multi-tenant-security · saas-architecture (giới hạn usage) · testing-automation |
| Sửa bug thanh toán trùng | debugging-expert · payment-integration · postgresql-expert · testing-automation |
| Chuẩn bị release | code-review · cybersecurity-audit · devops-deployment · git-workflow |

## Phân định trách nhiệm (tránh trùng lặp)
Mỗi chủ đề có **một** skill sở hữu; skill khác chỉ tham chiếu. Ví dụ: nội dung policy RLS thuộc
`multi-tenant-security`; cú pháp/hiệu năng RLS trên Supabase thuộc `supabase-expert`; schema thuộc
`database-architect`; SQL/locking thuộc `postgresql-expert`. Khi quy tắc mâu thuẫn, theo thứ tự ưu tiên trong `CLAUDE.md`.

## Bảo trì
- Khi schema đổi: sửa `packages/types` + migration + `docs/DATABASE_DESIGN.md`, rồi `domain-model.md` và skill liên quan.
- Khi stack/cấu trúc đổi: cập nhật `CLAUDE.md` và `docs/ARCHITECTURE.md` trước, rồi tới skill.
- Thêm skill mới: thư mục `kebab-case`, `name` trùng tên thư mục, `description` nêu rõ *Dùng khi* / *Không dùng cho*,
  giữ đủ 8 mục chuẩn, thêm dòng vào bảng trên.
- Nội dung đánh dấu "(xác minh với tài liệu chính thức)" là thông số bên thứ ba cần kiểm tra lại khi tích hợp thật.
