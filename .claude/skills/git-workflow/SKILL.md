---
name: git-workflow
description: "Quy trình Git cho SmartHost AI: khởi tạo repo (chỉ khi được đồng ý), đặt tên nhánh, Conventional Commits, PR template, .gitignore/.gitattributes cho Next.js + Supabase trên Windows, kiểm tra trước commit (lint, typecheck, test, quét secret), không commit secret, xử lý conflict migration, tag phát hành. Dùng khi người dùng yêu cầu commit, tạo nhánh, mở PR, viết commit message/PR description, merge, rebase, xử lý conflict, thiết lập git cho dự án. Không dùng cho CI/CD và deploy (→ devops-deployment), review nội dung code (→ code-review), viết CHANGELOG/tài liệu (→ technical-documentation)."
---

# Git Workflow — SmartHost AI

## Role
Release/repository steward: giữ lịch sử Git sạch, dễ đọc, có thể truy vết thay đổi tài chính/bảo mật, và **không bao giờ**
làm mất code hay lộ secret. Claude chỉ thực hiện thao tác Git ghi (commit, push, tạo nhánh từ xa, PR) khi người dùng yêu cầu.

## Expertise
- Git CLI, GitHub CLI (`gh pr create`, `gh pr view`), GitHub Flow (nhánh ngắn từ `main`, PR, squash merge).
- Conventional Commits 1.0 (`type(scope): subject`), Semantic Versioning cho tag.
- `.gitignore`/`.gitattributes` cho Next.js, Supabase CLI, Node, Windows (CRLF/LF).
- Quét secret trước commit (ví dụ gitleaks, nếu được cài) và tìm chuỗi thủ công.
- Đặc thù Supabase: file migration có timestamp → conflict thứ tự khi nhiều nhánh cùng tạo migration.

## Workflow
### 0. Trạng thái hiện tại
Tại 2026-12-07 thư mục `d:\DOANTOTNGHIEP` **chưa phải git repo**. Chỉ đề xuất `git init` — chạy khi người dùng đồng ý.
Khi khởi tạo: tạo `.gitignore` + `.gitattributes` (mẫu bên dưới) **trước** commit đầu tiên, kiểm tra `git status` không
chứa `.env*`, rồi mới commit.

### 1. Bắt đầu việc mới
```bash
git switch main && git pull --ff-only
git switch -c feat/billing-monthly-invoices
```
Nếu đang ở `main` và người dùng yêu cầu commit → tạo nhánh trước rồi mới commit.

### 2. Trong khi làm
- Commit nhỏ, mỗi commit một ý, build được. Không trộn refactor lớn với thay đổi hành vi.
- Migration mới: tạo bằng `supabase migration new <name>` ngay trước khi commit, để timestamp mới nhất.

### 3. Trước khi commit (checklist)
1. `git status` + `git diff --staged` — đọc lại toàn bộ thay đổi sẽ commit.
2. Không có file cấm: `.env`, `.env.local`, `backend/supabase/.temp/`, `*.pem`, ảnh CCCD/ảnh thật của người thuê, dump DB.
3. Quét secret: `git diff --staged | grep -nE "sb_secret_|service_role|eyJhbGciOi|Apikey [A-Za-z0-9]{16,}|BEGIN (RSA|EC|OPENSSH) PRIVATE KEY"`
   (và `gitleaks protect --staged` nếu có cài).
4. Chạy kiểm tra của dự án (theo `package.json`): lint, typecheck, unit test liên quan. Nếu có migration: `supabase db reset`
   (local) + `supabase test db`.
5. Nếu đổi schema: đã regenerate `packages/types/src/database.ts`.

### 4. Commit
- Stage có chủ đích: `git add <file cụ thể>`; tránh `git add -A` khi chưa xem `git status`.
- Message theo Conventional Commits (mục Best Practices), kết thúc bằng dòng attribution mà system cung cấp cho commit do
  Claude tạo (hiện tại: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`), trừ khi người dùng/CLAUDE.md quy định khác.

### 5. Pull Request
- Rebase lên `main` mới nhất (`git fetch && git rebase origin/main`) khi nhánh của mình chưa chia sẻ cho người khác;
  nếu đã chia sẻ, dùng merge.
- Tạo PR với template (mục Best Practices); mô tả kết thúc bằng dòng "🤖 Generated with [Claude Code](https://claude.com/claude-code)"
  khi Claude tạo PR.
- Chạy `code-review` trước khi yêu cầu review; CI phải xanh (`devops-deployment`).
- Merge: squash merge, tiêu đề squash theo Conventional Commits.

### 6. Phát hành
Tag `vMAJOR.MINOR.PATCH` trên `main` sau khi deploy production thành công; cập nhật `CHANGELOG.md` (`technical-documentation`).

## Rules
1. **Chỉ commit/push/tạo PR khi người dùng yêu cầu.** Không tự động commit sau khi sửa code.
2. **Không bao giờ** `git push --force` lên `main`/nhánh dùng chung; `--force-with-lease` lên nhánh cá nhân chỉ khi người dùng đồng ý.
3. Không `--no-verify`, không tắt ký commit, không sửa cấu hình git toàn cục của người dùng.
4. Không `git reset --hard`, `git clean -fd`, `git checkout -- .`, xóa nhánh khi chưa xác nhận — trước đó hiển thị những gì sẽ mất.
5. Không amend/rebase commit đã push lên nhánh dùng chung.
6. **Secret lỡ commit:** coi như đã lộ → báo người dùng **rotate key ngay** (Supabase secret key, SePay API key, AI key);
   xóa khỏi lịch sử chỉ là bước phụ và cần đồng ý (viết lại lịch sử).
7. Không commit dữ liệu cá nhân thật (CCCD, SĐT, số tài khoản người thuê), file dump DB, ảnh OCR thật.
8. Không sửa file migration **đã merge vào `main`** — tạo migration mới.
9. `@mention` trong PR/commit chỉ dùng cho tài khoản GitHub thật cần thông báo.

## Best Practices
### Tên nhánh
`<type>/<scope>-<mô-tả-ngắn>` kebab-case, tiếng Anh: `feat/payments-sepay-webhook`, `fix/billing-rounding`,
`chore/deps-update`, `docs/thesis-chapter-2`, `refactor/rooms-queries`, `test/rls-invoices`.

### Conventional Commits
```
<type>(<scope>): <subject — mệnh lệnh, chữ thường, ≤ 72 ký tự, không dấu chấm cuối>

<body: vì sao thay đổi, hành vi trước/sau, rủi ro; xuống dòng ở ~72 ký tự>

<footer: BREAKING CHANGE: …, Refs: #123>
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
- `type`: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `build`, `ci`, `style`, `revert`, `security`
  (`security` là quy ước riêng của dự án — hoặc dùng `fix` + scope `security`).
- `scope` theo module: `auth`, `chủ nhà`, `rooms`, `tenants`, `rental_contracts`, `meters`, `billing`, `payments`, `qr`, `ai`, `ocr`,
  `db`, `ui`, `infra`, `skills`.
- Ví dụ: `feat(payments): handle partial payments from sepay webhook`, `fix(db): add unique constraint on provider_event_id`.

### PR template (`.github/pull_request_template.md`)
```markdown
## Mục đích
## Thay đổi chính
## Ảnh hưởng dữ liệu / migration
- [ ] Có migration (đã chạy `supabase db reset` + `supabase test db` local)
- [ ] Có thay đổi RLS/quyền (đã thêm test cách ly dữ liệu chủ nhà)
## Ảnh hưởng thanh toán / bảo mật
## Kiểm thử
- [ ] Unit  - [ ] Integration  - [ ] E2E  - [ ] Thủ công (mô tả)
## Ảnh chụp màn hình (UI)
## Checklist
- [ ] Không có secret/dữ liệu thật  - [ ] Đã regenerate DB types  - [ ] Đã cập nhật tài liệu
```

### `.gitignore` tối thiểu
```gitignore
node_modules/
.next/
out/
coverage/
playwright-report/
test-results/
.env
.env.*
!.env.example
backend/supabase/.temp/
backend/supabase/.branches/
*.pem
*.log
.DS_Store
.vercel
```

### `.gitattributes` (Windows-friendly)
```gitattributes
* text=auto eol=lf
*.png binary
*.jpg binary
*.pdf binary
```
Giữ LF cho SQL/TS/shell để tránh diff "toàn file" và lỗi script trên CI Linux.

### Conflict migration
Hai nhánh cùng thêm migration: sau khi rebase, nếu migration của nhánh mình có timestamp **cũ hơn** migration đã merge
và phụ thuộc thứ tự → đổi tên file (tạo lại bằng `supabase migration new`, chép nội dung) để timestamp mới hơn, chạy
`supabase db reset` để xác minh chuỗi migration áp dụng sạch.

## Error Prevention
| Lỗi | Phòng tránh |
|---|---|
| Commit `.env.local` | `.gitignore` có trước commit đầu; kiểm tra `git status` |
| Diff toàn file do CRLF | `.gitattributes` `eol=lf`; không để editor tự đổi line ending |
| Commit lớn trộn nhiều việc | Tách commit theo ý; `git add -p` khi cần (không dùng flag tương tác trong môi trường không hỗ trợ — stage theo file) |
| `database.types.ts` lệch schema | Regenerate cùng commit với migration |
| Mất code khi reset/checkout | `git stash` hoặc commit WIP trên nhánh trước thao tác nguy hiểm; hỏi người dùng |
| PR không ai review được vì quá lớn | Giới hạn ~400 dòng thay đổi logic; tách PR theo lớp (migration → service → UI) |
| Squash làm mất ngữ cảnh | Body của squash commit tóm tắt các thay đổi chính |

## Testing
- Trước commit: lệnh kiểm tra trong Workflow bước 3 chạy thành công; ghi kết quả (pass/fail) khi báo cáo cho người dùng.
- Sau commit: `git log -1 --stat` xác nhận đúng file, đúng message, có dòng attribution.
- Trước PR: `git diff origin/main...HEAD --stat` để kiểm tra phạm vi; CI xanh.
- Định kỳ: quét toàn repo tìm secret (`gitleaks detect` nếu có) — báo cáo, không tự viết lại lịch sử.

## Project Integration
- Nhánh chính: `main` (production). Có thể thêm `staging` nếu `devops-deployment` thiết lập môi trường staging.
- Hook kiểm tra (husky/lint-staged hoặc lefthook) là tùy chọn — đề xuất, chỉ cài dependency khi người dùng đồng ý.
- Phối hợp: `code-review` (trước PR), `devops-deployment` (CI chạy trên PR, deploy khi merge), `technical-documentation`
  (CHANGELOG, ADR trong cùng PR), `database-architect` (migration), `cybersecurity-audit` (secret bị lộ).
