# SmartHost AI — Load tests (k6)

Bộ kiểm thử tải cho yêu cầu 1.000 người dùng đồng thời. Kế hoạch, mô hình tải và tiêu chí đạt: [docs/LOAD_TEST_PLAN.md](../../docs/LOAD_TEST_PLAN.md).
Kết quả chính thức ghi vào `docs/LOAD_TEST_REPORT.md` (kèm cấu hình môi trường).

> **An toàn:** không bao giờ chạy stress/soak trên production. Mọi script tự từ chối URL không nằm trong `ALLOWED_TARGETS`
> (mặc định `localhost,127.0.0.1,staging`). Supabase gói Free có giới hạn tài nguyên và rate limit Auth riêng
> (xác minh với tài liệu Supabase) — chỉ chạy tải lớn trên project staging được phép.

## 1. Cài đặt

| Thành phần | Cách lấy |
|---|---|
| k6 v2.4.0 | Đã cài không cần quyền admin tại `%LOCALAPPDATA%\Programs\k6\k6.exe`. Máy khác: tải zip Windows amd64 từ https://github.com/grafana/k6/releases rồi giải nén, hoặc đặt biến `K6_BIN` trỏ tới `k6.exe`. |
| Node.js ≥ 20 | Chạy wrapper `tools/run-k6.mjs` và công cụ phân tích |
| Web app | `npm run build:web` rồi `npx next start` trong `frontend/web` (đo bản production, không đo `next dev`) |

`tools/run-k6.mjs` tìm k6 theo thứ tự: `K6_BIN` → `%LOCALAPPDATA%\Programs\k6\k6.exe` → `k6` trên PATH. Không cần sửa PATH hệ thống.

## 2. Hai tầng kiểm thử

| Tầng | Đo cái gì | Chạy được khi |
|---|---|---|
| **A — app tier** | Trang Next.js thật (SSR, proxy, data source) tại `BASE_URL`; endpoint `/api/telemetry`, `/api/health` | Ngay bây giờ với `DATA_MODE=demo` (dữ liệu mẫu, **không có DB**). Với Supabase: cần cookie phiên thật (mục 4). |
| **B — data tier** | Supabase Auth (đăng nhập) + PostgREST (đọc qua RLS) + RPC (ghi) trực tiếp | Khi có project Supabase staging + tài khoản kiểm thử |

Kết quả tầng A ở chế độ demo chỉ phản ánh **tầng ứng dụng trên máy đang chạy** — không chứng minh khả năng chịu tải của database.

## 3. Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `BASE_URL` | `http://localhost:3000` | Web app cần đo |
| `DATA_MODE` | `demo` | `demo`: đăng nhập bằng cookie `sh_demo_role`; `supabase`: dùng `SESSIONS_FILE` |
| `SESSIONS_FILE` | `../results/sessions.json` (tính từ `lib/`) | Cookie phiên do `tools/make-session-cookies.mjs` tạo — nên truyền **đường dẫn tuyệt đối** |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | — | Tầng B |
| `TEST_USERS_FILE` | — | CSV `email,password,role[,room_id]` — **đường dẫn tuyệt đối**, chỉ tài khoản kiểm thử, không commit (mẫu: `data/test-users.example.csv`) |
| `ALLOWED_TARGETS` | `localhost,127.0.0.1,staging` | Host được phép đo (so khớp chuỗi con) |
| `I_UNDERSTAND_NOT_PRODUCTION` | — | `1` để bỏ chặn host lạ — chỉ khi có phê duyệt bằng văn bản |
| `SKIP_TELEMETRY` | `0` | `1` để bỏ qua `/api/telemetry` và `/api/health` |
| `THINK_MIN` / `THINK_MAX` | `3` / `8` | Thời gian suy nghĩ giữa thao tác (giây) |
| `MIX_OWNER` / `MIX_TENANT` | `70` / `25` | Tỷ lệ % persona (còn lại là admin; 10% owner-side là MANAGER) |
| `RUN_ID` | `run-<epoch>` | Gắn vào `props.load_run_id` của sự kiện để đối chiếu mất/trùng |
| `RESULTS_DIR` | `tests/load/results` | Nơi ghi báo cáo `.json` + `.md` |
| Theo kịch bản | `SMOKE_DURATION`, `VUS`, `NORMAL_DURATION`, `TARGET_VUS`, `HOLD`, `RAMP_*`, `LOGIN_PEAK_RATE`, `PEAK_DURATION`, `RECOVERY`, `INGEST_VUS`, `BATCH_SIZE`, `EVENT_INTERVAL_S`, `DUP_RATE`, `MAX_RETRIES`, `STRESS_MAX`, `STEP`, `STEP_DURATION`, `SOAK_VUS`, `SOAK_DURATION` | Xem đầu mỗi file trong `scenarios/` |

## 4. Lệnh chạy (PowerShell, tại thư mục gốc repo)

```powershell
# Web production server (cửa sổ riêng)
cd frontend/web; $env:DATA_MODE="demo"; $env:ALLOW_DEMO_IN_PRODUCTION="1"; npm run build; npx next start -p 3000   # SEC-011: demo trên bản production cần cờ này

# 1 — Smoke (10 VUs)
npm run load:smoke -- -e BASE_URL=http://localhost:3000 -e DATA_MODE=demo
# 2 — Normal load (100 VUs, 10 phút)
npm run load:normal -- -e BASE_URL=http://localhost:3000
# 3 — Target load (100 → 500 → 1.000, giữ 15 phút)
npm run load:target -- -e BASE_URL=https://staging.example -e ALLOWED_TARGETS=staging.example -e DATA_MODE=supabase -e SESSIONS_FILE=D:/path/sessions.json
# 4 — Login burst (tầng B)
npm run load:login-burst -- -e SUPABASE_URL=https://<ref>.supabase.co -e SUPABASE_PUBLISHABLE_KEY=sb_publishable_... -e TEST_USERS_FILE=D:/secure/test-users.csv -e ALLOWED_TARGETS=<ref>.supabase.co -e LOGIN_PEAK_RATE=20
# 5 — Log ingestion (1.000 VUs, ~200 sự kiện/giây)
npm run load:ingestion -- -e BASE_URL=http://localhost:3000 -e RUN_ID=ingest-001
# 6 — Stress (bậc 500 VUs tới STRESS_MAX, sau đó hồi phục) — xuất timeline để tìm điểm gãy
npm run load:stress -- -e BASE_URL=http://localhost:3000 --out csv=tests/load/results/stress.csv
npm run load:timeline -- tests/load/results/stress.csv 30
# 7 — Soak (300 VUs, 2 giờ)
npm run load:soak -- -e BASE_URL=http://localhost:3000 -e SOAK_DURATION=2h --out csv=tests/load/results/soak.csv
```

Phiên Supabase thật cho tầng A (chưa kiểm thử — cần project Supabase):

```powershell
$env:SUPABASE_URL="https://<ref>.supabase.co"; $env:SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
$env:TEST_USERS_FILE="D:/secure/test-users.csv"; node tests/load/tools/make-session-cookies.mjs
```

File `results/sessions.json` chứa cookie đăng nhập thật → đã nằm trong `.gitignore`; xóa sau khi đo.

## 5. Đọc kết quả

Mỗi lần chạy ghi `results/<kịch bản>-<thời điểm>.md` (bảng p50/p95/p99, throughput, tỷ lệ 5xx, bộ đếm sự kiện, từng ngưỡng PASS/FAIL)
và `.json` (toàn bộ dữ liệu k6). Mã thoát k6 khác 0 khi có ngưỡng thất bại (99 = vượt ngưỡng).

| Chỉ số | Nghĩa |
|---|---|
| `read_latency` / `write_latency` / `login_latency` | Thời gian phản hồi theo loại thao tác (gắn tag `group` theo nhóm endpoint) |
| `http_5xx` | Tỷ lệ phản hồi 5xx hoặc mất kết nối — mục tiêu < 1% |
| `auth_redirects` | Số lần bị đẩy về `/login` — phải bằng 0 (phiên hỏng hoặc hết hạn) |
| `events_sent` / `events_accepted` / `events_duplicates` / `events_unacknowledged` | Đối chiếu tiếp nhận sự kiện; `events_unacknowledged` phải = 0 sau retry |
| `login_rate_limited` vs `login_system_errors` | 429 do giới hạn tần suất ≠ lỗi hệ thống (5xx/timeout) |

Bảng tổng kết của k6 chỉ là số gộp. Với stress/soak, dùng `--out csv=…` + `npm run load:timeline` để xem độ trễ/lỗi theo từng khoảng 30 s.

## 6. Cấu trúc

```
tests/load/
  lib/config.js      env, chặn target, ngưỡng, persona   lib/metrics.js  metric tùy chỉnh
  lib/app.js         tầng A: trang Next.js theo persona  lib/supabase.js tầng B: Auth + PostgREST + RPC
  lib/telemetry.js   client /api/telemetry (batch, idempotency)   lib/summary.js  báo cáo .md/.json
  scenarios/01-smoke.js … 07-soak.js
  tools/run-k6.mjs  tools/analyze-timeline.mjs  tools/make-session-cookies.mjs
  data/test-users.example.csv   results/ (git-ignored)
```
