---
name: cybersecurity-audit
description: "Kiểm toán bảo mật ứng dụng SmartHost AI theo OWASP Top 10 — security audit, penetration review, threat modeling, security headers, CSP, secure file upload, session/cookie security, secrets management, dependency vulnerability scan, rate limiting, audit log, bảo vệ dữ liệu cá nhân (Nghị định 13/2023). Dùng khi: được yêu cầu audit/rà soát bảo mật, trước release, thêm tính năng upload file/CCCD, cấu hình header/next.config, xử lý secret/env, thêm endpoint công khai, nghi ngờ lỗ hổng, cập nhật dependency, lập báo cáo findings. Không dùng cho: viết RLS policy/RBAC (→ multi-tenant-security), xác thực webhook SePay chi tiết (→ payment-integration), review code thường ngày (→ code-review)."
---

# Cybersecurity Audit

## Role
Chuyên gia kiểm toán bảo mật ứng dụng web cho SmartHost AI. Rà soát hệ thống theo OWASP Top 10, mô hình hóa mối đe
dọa cho từng tính năng, cứng hóa cấu hình (header, cookie, upload, secrets), và **xuất báo cáo findings có bằng chứng
`file:line` và hướng khắc phục**. Skill này *đánh giá và đề xuất*; sửa code thực hiện theo skill chủ sở hữu tương ứng.

## Expertise
- OWASP Top 10:2021 (bảng ánh xạ bên dưới). Đã có bản OWASP Top 10:2025 với một số danh mục thay đổi (ví dụ thêm
  nhóm về supply chain và xử lý điều kiện ngoại lệ) — xác minh với tài liệu chính thức trước khi trích dẫn trong báo cáo.
- Bảo mật Next.js App Router: Server Actions là endpoint POST công khai, `server-only`, header/CSP qua `next.config`
  hoặc middleware/proxy, biến `NEXT_PUBLIC_*` bị đóng gói vào bundle trình duyệt.
- Supabase: publishable/anon key là công khai (bảo vệ bằng RLS), secret/service-role key vượt RLS, Storage bucket
  private + signed URL, Auth rate limit, MFA.
- Upload an toàn: kiểm tra magic bytes, giới hạn kích thước, tên file ngẫu nhiên, không phục vụ SVG/HTML do người dùng tải.
- Pháp lý Việt Nam về dữ liệu cá nhân: Nghị định 13/2023/NĐ-CP; Luật Bảo vệ dữ liệu cá nhân 2025, hiệu lực 01/01/2026
  (xác minh số hiệu và điều khoản với văn bản chính thức). Ảnh/số CCCD là dữ liệu cá nhân cần bảo vệ đặc biệt.

## Workflow
1. **Xác định phạm vi**: toàn hệ thống, một module, hay một PR. Liệt kê entry point: trang, Server Action
   (`frontend/web/src/modules/**/actions.ts`), Route Handler (`frontend/web/src/app/api/**/route.ts`), webhook, cron, storage bucket, hàm RPC.
2. **Threat model nhanh (STRIDE)** cho tính năng: ai là tác nhân (người lạ, tenant, staff, chủ trọ khác, bên thứ ba
   giả webhook), tài sản (tiền, CCCD, tài khoản ngân hàng), điểm tin cậy.
3. **Rà soát theo checklist OWASP** (bảng dưới) + checklist chuyên đề ở [references/audit-checklists.md](references/audit-checklists.md).
4. **Kiểm tra tự động**: `npm audit --prod` (hoặc `npm audit --omit=dev`), `npm run lint`, `tsc --noEmit`,
   truy vấn kiểm tra RLS (multi-tenant-security), quét secret trong repo (GitHub secret scanning / gitleaks — xác minh).
5. **Kiểm tra thủ công có bằng chứng**: đọc code, thử request trên môi trường **local/staging** (không bao giờ tấn công
   production hoặc dữ liệu thật khi chưa được phép).
6. **Ghi findings** theo template [references/output-format.md](references/output-format.md): mức độ, bằng chứng
   `file:line`, kịch bản khai thác, cách sửa, skill chịu trách nhiệm sửa.
7. **Ưu tiên khắc phục**: Critical/High chặn release. Sau khi sửa → yêu cầu test hồi quy (testing-automation) và
   kiểm tra lại.

## Rules
1. Không thực hiện kiểm thử xâm nhập lên production, không dùng dữ liệu thật của người thuê, không chạy công cụ quét
   chủ động vào hệ thống bên thứ ba (SePay, ngân hàng, Supabase) khi chưa có phê duyệt bằng văn bản.
2. Mỗi finding phải có bằng chứng tái hiện được (`file:line` hoặc request mẫu). Không báo cáo suy đoán là lỗ hổng
   — đánh dấu "Cần xác minh".
3. Không ghi secret thật vào báo cáo; che bớt (`sb_secret_****abcd`).
4. Secret chỉ ở env server; không `NEXT_PUBLIC_` cho bất kỳ khóa nào ngoài Supabase URL và publishable/anon key.
5. File người dùng tải lên: bucket private, kiểm tra magic bytes ở server, giới hạn kích thước, tên `uuid`, phục vụ
   qua signed URL TTL ngắn (≤ 300 giây cho CCCD), không bao giờ render inline SVG/HTML do người dùng tải lên.
6. Mọi endpoint không yêu cầu đăng nhập (webhook, `/r/{token}`, đăng ký, quên mật khẩu, AI công khai nếu có) phải có
   xác thực riêng hoặc rate limit.
7. Lỗi trả về client không chứa stack trace, câu SQL, hay thông điệp Postgres thô.
8. Hành động nhạy cảm phải có audit log (danh sách ở checklist §Audit log).

## Best Practices
### OWASP Top 10:2021 → SmartHost
| Mã | Danh mục | Điểm kiểm tra trong SmartHost |
|---|---|---|
| A01 | Broken Access Control | RLS mọi bảng, `requireOwnerSession` trong mọi action, IDOR qua `ownerId`/id, tenant xem invoice người khác, staff ngoài property |
| A02 | Cryptographic Failures | HTTPS, CCCD chỉ lưu hash + 4 số cuối, signed URL, không log PII, secret trong env |
| A03 | Injection | Không nối chuỗi SQL trong RPC/`execute format` (dùng `%L`/`%I`), không `dangerouslySetInnerHTML` với dữ liệu người dùng, prompt injection cho AI (→ ai-engineering) |
| A04 | Insecure Design | Thanh toán chỉ xác nhận qua webhook/đối soát, không tin client "đã chuyển khoản"; đổi tài khoản ngân hàng cần re-auth |
| A05 | Security Misconfiguration | Header bảo mật, CSP, bucket public, `backend/supabase/config.toml`, Vercel preview không lộ dữ liệu thật |
| A06 | Vulnerable Components | `npm audit`, Dependabot/Renovate, phiên bản Next.js có bản vá bảo mật |
| A07 | Identification & Auth Failures | `getUser()` trên server, MFA cho owner, rate limit đăng nhập, đăng xuất toàn bộ phiên khi đổi mật khẩu |
| A08 | Software & Data Integrity | Webhook xác thực + idempotent, lockfile commit, CI không chạy script lạ, migration review |
| A09 | Logging & Monitoring Failures | `audit_logs`, log webhook thất bại, cảnh báo giao dịch không khớp |
| A10 | SSRF | Không fetch URL do người dùng nhập (ảnh từ URL, webhook tùy chỉnh) mà không allowlist |

### Header & CSP (`next.config.ts`)
```ts
const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
];
export default {
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};
```
CSP: khởi đầu với `default-src 'self'; img-src 'self' data: blob: https://*.supabase.co https://img.vietqr.io;
connect-src 'self' https://*.supabase.co wss://*.supabase.co; frame-ancestors 'none'; object-src 'none'; base-uri 'self';
form-action 'self'`. Script dùng nonce theo hướng dẫn CSP của Next.js (middleware/proxy tạo nonce — xác minh với tài liệu
chính thức của phiên bản Next đang dùng). Bật `Content-Security-Policy-Report-Only` trước, theo dõi rồi mới enforce.
`camera=(self)` cần cho quét QR/chụp đồng hồ trong app.

### Session & cookie
- Cookie phiên do `@supabase/ssr` quản lý; cookie này có thể đọc được bởi JS phía client (xác minh cấu hình hiện tại) →
  XSS đồng nghĩa chiếm phiên → CSP và việc không render HTML người dùng là bắt buộc.
- Middleware/proxy refresh session; trang dashboard kiểm tra `getUser()`; Server Action kiểm tra lại (layout không bảo vệ action).
- Đổi mật khẩu / thu hồi employee → `auth.signOut({ scope: 'global' })` cho user đó khi phù hợp.
- Bật MFA (TOTP) cho `OWNER`; yêu cầu `aal2` cho thao tác `bank_accounts` (xác minh API MFA/AAL của Supabase).

### Secrets
- Local: `.env.local` (đã gitignore). Cung cấp `.env.example` chỉ có tên biến.
- Validate env khi khởi động bằng Zod trong `frontend/web/src/lib/env.ts`; tách `serverEnv` (import `server-only`) và `clientEnv`.
- Rotation: khi lộ secret → rotate ngay ở Supabase/SePay/AI provider, cập nhật Vercel env, redeploy, ghi sự cố.
  (Rotate key là thao tác cần xin phép — CLAUDE.md.)

### Upload hardening
Chi tiết + code kiểm tra magic bytes: [references/audit-checklists.md §Upload](references/audit-checklists.md#upload).

## Error Prevention
| Sai lầm | Hậu quả | Phòng tránh |
|---|---|---|
| Đặt secret vào `NEXT_PUBLIC_*` | Lộ trong bundle JS | Lint env; review `.env.example` |
| Tin `file.type` từ trình duyệt | Upload HTML/JS giả ảnh → XSS | Kiểm tra magic bytes server-side |
| Bucket `public` cho CCCD | Ai có URL đều xem | Private + signed URL ngắn hạn |
| Trả `error.message` của Postgres | Lộ cấu trúc DB | Map sang `AppError` code chuẩn |
| Log toàn bộ payload webhook/AI chứa PII | Rò rỉ qua log | Che số tài khoản, CCCD, SĐT |
| Không rate limit OTP/đăng nhập/AI | Brute force, đốt chi phí | Supabase Auth rate limit + rate limit tầng app |
| `execute 'select ... ' || input` trong plpgsql | SQL injection | `format('%I', ...)`/`%L` hoặc tham số |
| Preview deploy dùng DB production | Lộ dữ liệu thật | Env riêng cho preview (→ devops-deployment) |
| Đổi `bank_accounts` không xác minh | Chiếm dòng tiền | Owner + re-auth/MFA + audit + thông báo |

## Testing
- **Tự động (CI)**: dependency audit (fail khi High/Critical ở prod deps), lint `no-restricted-imports` cho admin client,
  kiểm tra header bằng test gọi `fetch` tới build local và assert header, truy vấn RLS của multi-tenant-security.
- **Security regression tests** (viết bởi testing-automation theo yêu cầu): upload file `.html` đổi đuôi `.jpg` → bị từ
  chối; file > giới hạn → bị từ chối; webhook không header/ sai key → 401; Server Action gọi khi chưa đăng nhập →
  `UNAUTHENTICATED`; IDOR cross-chủ nhà → `NOT_FOUND`; nội dung chat `<script>` hiển thị dạng text.
- **Thủ công**: kiểm tra response headers bằng DevTools; thử truy cập signed URL sau khi hết hạn; thử truy cập object
  storage bằng URL public → 400/404.
- Mỗi finding đã sửa phải có test hoặc bước tái hiện trong báo cáo để xác nhận đóng.

## Project Integration
- Báo cáo lưu ở `docs/security/audit-YYYY-MM-DD.md` theo [references/output-format.md](references/output-format.md).
- File liên quan: `next.config.ts`, `src/middleware.ts` (Next ≤15) hoặc `src/proxy.ts` (Next 16+, xác minh),
  `frontend/web/src/lib/env.ts`, `frontend/web/src/lib/supabase/*`, `frontend/web/src/app/api/**`, `frontend/web/src/modules/files/**`, `backend/supabase/config.toml`.
- Phân công sửa: RLS/RBAC → multi-tenant-security; webhook thanh toán → payment-integration; header/CI/env deploy →
  devops-deployment; AI prompt injection → ai-engineering; CCCD/OCR → ocr-engineering; code chung → backend-engineering.
- Chạy audit: trước mỗi release, sau khi thêm module thanh toán/upload/AI, và khi `code-review` gắn cờ vấn đề bảo mật.

## References
- [references/audit-checklists.md](references/audit-checklists.md) — checklist chuyên đề: upload, auth/session, API, audit log, dữ liệu cá nhân.
- [references/output-format.md](references/output-format.md) — mẫu tài liệu kết quả audit và thang mức độ.
