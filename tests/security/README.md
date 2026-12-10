# tests/security — red-team regression suites

Phạm vi được phép: [docs/SECURITY_TEST_SCOPE.md](../../docs/SECURITY_TEST_SCOPE.md). Mỗi kịch bản in `PASS` (bị chặn),
`VULN` (khai thác được — mã SEC trong [docs/VULNERABILITY_REGISTER.md](../../docs/VULNERABILITY_REGISTER.md)), `INFO`, `SKIP`.
Exit code ≠ 0 khi còn `VULN` → dùng làm cổng hồi quy sau khi sửa.

| File | Chạy | Cần gì |
|---|---|---|
| `db-attacks.mjs` | `node tests/security/db-attacks.mjs` | Không cần server. PGlite + toàn bộ `backend/supabase/migrations`, vai trò `authenticated`/`anon` + JWT claims như PostgREST |
| `web-attacks.mjs` | `BASE_URL=http://localhost:3300 node tests/security/web-attacks.mjs` | Web đang chạy (`DATA_MODE=demo` + `ALLOW_DEMO_IN_PRODUCTION=1` vì `next start` là production — SEC-011). Chỉ chấp nhận localhost (đặt `SEC_ALLOW_TARGET=1` cho staging đã được duyệt) |
| `gitleaks.toml` | `gitleaks dir . --config tests/security/gitleaks.toml --redact` | Gitleaks ≥ 8.30 |
| `lib/pglite-supabase.mjs` | — | Bản sao đóng băng của shim Supabase (độc lập với `scripts/lib`) |

Giới hạn: không có GoTrue/PostgREST/Storage API thật, không kiểm race condition (PGlite một phiên). Không chạy suite web vào
production; số request được giữ nhỏ (≤ 20 cho kiểm tra rate limit).
