# AGENTS.md — Homi Multi-Agent Collaboration Rules

> **Quy tắc bắt buộc cho mọi AI agent làm việc trên Homi (tên cũ SmartHost AI).**
> Phiên bản: 2.0 · Ngày hiệu lực: 2026-12-07 · Chủ sở hữu: Lead Developer
> Các AI không nhìn thấy workspace của nhau: bàn giao qua Git (branch, PR, GitHub Issues) và `docs/DEVELOPMENT_STATUS.md`.

---

## 1. Nguồn sự thật (Source of Truth)

| Tài liệu | Nội dung | Cập nhật khi nào |
|---|---|---|
| `AGENTS.md` (file này) | Quy tắc phối hợp giữa các AI | Quy trình thay đổi |
| `docs/ARCHITECTURE.md` | Kiến trúc, stack, monorepo, route map, ADR | Trước khi code kiến trúc mới |
| `docs/SRS.md` | Đặc tả nghiệp vụ, user story, tiêu chí nghiệm thu | Trước khi implement tính năng |
| `docs/DATABASE_DESIGN.md`, `docs/ERD.md` | Schema, quan hệ, RLS, hàm DB | Trước khi viết migration |
| `docs/API_SPECIFICATION.md` | Server actions, mutations, route handlers, mã lỗi | Khi thêm/sửa thao tác |
| `docs/SECURITY.md` | Mô hình bảo mật, ma trận quyền | Khi thay đổi auth/RLS/storage |
| `docs/UI_UX_GUIDELINE.md` | Design system, component, văn phong | Khi đổi token/component |
| `docs/DEVELOPMENT_STATUS.md` | Tiến độ, task, lock table, blockers | Sau mỗi task |
| `docs/ROADMAP.md` | Phase 0–8 với 5 mức trạng thái | Khi hoàn thành mốc |
| `packages/types/src/*` | **Hợp đồng code**: kiểu bảng, `SmartHostDataSource`, `ActionResult` | Cùng PR với migration |
| `CLAUDE.md`, `.claude/skills/` | Quy ước code + 22 skill cho Claude Code | Khi quy ước thay đổi |

GitHub là nơi lưu source code chính thức. Quyết định kiến trúc quan trọng phải có ADR trong `docs/adr/` trước khi implement.

---

## 2. Phân chia trách nhiệm

### 2.1 Claude Code — Lead Developer (Backend)
**Phụ trách:** backend, database, Supabase, authentication, authorization, business logic, payment, API, migration.

**Được sửa độc lập:**
```
backend/supabase/**                                  # migrations, seed, tests, functions
scripts/**                                   # validate-migrations.mjs
packages/types/**  packages/schemas/**  packages/shared/**  backend/api/**
frontend/web/src/app/api/**                      # webhook, cron route handlers
frontend/web/src/**/actions.ts                   # server actions
frontend/web/src/lib/supabase/**  frontend/web/src/lib/auth/**  frontend/web/src/lib/env.ts
frontend/mobile/src/services/**                  # Supabase client / session của mobile
```
**Cần phối hợp:** trang/component UI web và mobile (Antigravity); thay đổi hợp đồng `packages/types` ảnh hưởng UI → báo trước.

### 2.2 Google Antigravity — Frontend Developer & Agent Coordinator
**Phụ trách:** UI/UX website và mobile, dashboard, component design, responsive, browser testing, tích hợp frontend;
điều phối task song song và phát hiện xung đột file.

**Được sửa độc lập:**
```
frontend/web/src/app/**/page.tsx | layout.tsx | loading.tsx | error.tsx | not-found.tsx   (trừ app/api/**)
frontend/web/src/components/**   frontend/web/src/modules/**/components/**   frontend/web/src/hooks/**
frontend/web/src/app/globals.css  frontend/web/public/**
frontend/mobile/src/app/**  frontend/mobile/src/components/**  frontend/mobile/src/modules/**  frontend/mobile/src/hooks/**
frontend/mobile/assets/**  frontend/mobile/app.json
packages/config/src/design-tokens.ts       # design system (báo Claude Code khi đổi)
tests/e2e/**
```
**Cần phối hợp:** `actions.ts`, `packages/{types,schemas,shared}`, `backend/api`, `backend/supabase/**` → Claude Code.

### 2.3 ChatGPT / Codex — Software Architect & Quality Assurance
**Phụ trách:** phân tích yêu cầu, kiểm tra kiến trúc, review code, phân tích lỗi, đánh giá bảo mật, kiểm thử nghiệp vụ,
đề xuất tối ưu.

**Được sửa:** `docs/SRS.md`, `docs/adr/**` (đề xuất), `docs/test-cases/**`, `docs/review-notes.md`; comment review trên PR.
**Khi Codex sửa code:** bắt buộc branch/worktree riêng `codex/<task-id>-<mô-tả>`, chỉ sửa file trong scope task, merge qua PR.

---

## 3. Quy trình giao việc
Mỗi task trong `docs/DEVELOPMENT_STATUS.md` phải có:
```
## TASK-XXX: <Tên>
**Module:** …  **AI phụ trách:** Claude Code | Antigravity | ChatGPT/Codex
**Trạng thái:** TODO | IN_PROGRESS | REVIEW | DONE | BLOCKED   **Priority:** P0–P3
**Dependency:** TASK-…
### Mô tả
### File được phép chỉnh sửa
### Tiêu chí hoàn thành
### Test bắt buộc
```
**Không giao cùng một file cho hai AI cùng lúc.** Trước khi sửa, kiểm tra *Lock table* trong `docs/DEVELOPMENT_STATUS.md`;
ghi file vào lock khi bắt đầu, xóa khi xong. Antigravity (coordinator) kiểm tra xung đột trước khi chia task song song.

---

## 4. Quy trình hoàn thành task (chạy ở root)
```
1. Kiểm tra source code thay đổi
2. npm run lint
3. npm run typecheck
4. npm test                         # Windows: chạy từ PowerShell nếu Git Bash lỗi vitest
5. npm run db:validate              # nếu đụng backend/supabase/migrations
6. npm run build:web                # nếu đụng web hoặc packages
7. (mobile) npx expo export -p android --output-dir <tmp> trong frontend/mobile — kiểm tra bundle
8. Kiểm tra bảo mật nếu liên quan auth/payment/upload/RLS
9. Cập nhật docs/DEVELOPMENT_STATUS.md (và tài liệu liên quan)
10. Commit (Conventional Commits) trên branch riêng → PR; không push thẳng vào main
11. Yêu cầu AI khác review nếu task P0/P1 hoặc liên quan payment/security
```
Không merge khi chưa kiểm thử. Báo trạng thái theo 5 mức: UI implemented · Backend implemented · Database connected ·
Integration tested · Production ready.

---

## 5. Quy tắc database
1. Một schema chính thức; mọi bảng nghiệp vụ có `owner_id uuid not null` + RLS bật.
2. Mọi thay đổi có migration trong `backend/supabase/migrations/` và cập nhật `packages/types` + `docs/DATABASE_DESIGN.md` cùng PR.
3. Không tạo bảng trùng lặp — kiểm tra `docs/DATABASE_DESIGN.md` trước.
4. Không sửa/xóa migration đã áp dụng; dùng migration mới (expand → migrate → contract).
5. Không thay đổi dữ liệu production từ AI agent.
6. Thuật ngữ: `tenants` = người thuê phòng; cách ly dữ liệu theo `owner_id` (chủ nhà). Vai trò: `SUPER_ADMIN`, `OWNER`, `MANAGER`, `STAFF`, `TENANT`.
7. Tiền: `bigint` VND số nguyên, hậu tố `_amount`. Bản ghi tài chính không DELETE — dùng `void`/`reversed`.

---

## 6. Quy tắc bảo mật
1. Không đưa secret vào source code; không commit `.env*` (chỉ `.env.example`).
2. Không chia sẻ credentials giữa các agent qua prompt — chỉ tham chiếu tên biến môi trường.
3. Không để agent tự truy cập production; không tự triển khai production khi chưa được phê duyệt.
4. Không tắt RLS để sửa lỗi.
5. Admin client (secret key) chỉ dùng ở server cho webhook/cron/tác vụ hệ thống — tự lọc `owner_id`, ghi audit log.
6. Không dùng storage public cho CCCD/giấy tờ xác minh; không lưu số CCCD đầy đủ.
7. Frontend không bao giờ tự xác nhận thanh toán.
8. `DATA_MODE=demo` không được bật ở production.

---

## 7. Mẫu báo cáo sau task
```markdown
### Báo cáo — TASK-XXX
**Files đã chỉnh sửa:** …
**Chức năng hoàn thành:** … (ghi rõ mức: UI implemented / Backend implemented / Database connected / Integration tested)
**Tests đã chạy & kết quả:** `npm test` — 26 passed …
**Lỗi còn tồn tại:** …
**Dependency cần AI khác xử lý:** …
```

---

## 8. Branch & commit
```
main                                   — chỉ nhận PR đã review + kiểm thử
feature/<task-id>-<mô-tả>  fix/<task-id>-<mô-tả>  codex/<task-id>-<mô-tả>
```
Commit: `<type>(<scope>): <mô tả tiếng Anh>` — types: feat, fix, refactor, test, docs, chore, perf, security.
PR: tiêu đề `[TASK-XXX] …`, mô tả gồm checklist, kết quả test, ảnh chụp UI (nếu có).

---

## 9. Giải quyết xung đột
Thứ tự ưu tiên: **Bảo mật & cách ly dữ liệu → Toàn vẹn dữ liệu tài chính → Tính đúng nghiệp vụ → Quy ước dự án →
Hiệu năng → Thẩm mỹ**. Mâu thuẫn kiến trúc giữa các AI → escalate lên project owner, không tự quyết.
