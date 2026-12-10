# LOAD TEST PLAN — SmartHost AI

> Kế hoạch kiểm thử tải cho mục tiêu **1.000 người dùng hoạt động đồng thời** (mở rộng 5.000–10.000 khi nâng hạ tầng).
> Mã kiểm thử: [`tests/load/`](../tests/load/README.md) (k6 v2.4.0). Kết quả: `docs/LOAD_TEST_REPORT.md`.
> Phiên bản 1.0 · 2026-12-08 · **Trạng thái: bộ script sẵn sàng; chưa có môi trường staging → chưa có kết quả nghiệm thu.**

## 1. Mục tiêu

1. Đo **riêng từng loại tải** (mục 2) và so với ngưỡng ở mục 5.
2. Tìm **điểm gãy thực tế** (stress) và **suy giảm theo thời gian** (soak).
3. Chứng minh **không mất / không ghi trùng** sự kiện đã được xác nhận tiếp nhận.
4. Chứng minh **không rò rỉ dữ liệu giữa chủ nhà** khi chịu tải (mọi phản hồi đều qua RLS; xem mục 7).

Chỉ được ghi `VERIFIED FOR 1,000 CONCURRENT USERS` khi Test 3 chạy đủ 1.000 VU × 15 phút trên **staging có cấu hình ghi rõ**
và mọi ngưỡng ở mục 5 đạt (tiêu chí đầy đủ: mục 8).

## 2. Các loại tải — không đánh đồng

| Loại tải | Định nghĩa | Đo bằng | Kịch bản |
|---|---|---|---|
| **Concurrent users** | Số người có phiên đang thao tác (kể cả lúc đang đọc màn hình) | k6 VUs có think time | 02, 03, 06, 07 |
| **Requests per second (RPS)** | Số HTTP request đến hệ thống mỗi giây | `http_reqs` rate | mọi kịch bản |
| **Login throughput** | Số lượt đăng nhập xử lý mỗi giây | arrival-rate executor (lượt/giây), `login_latency` | 04 |
| **Event ingestion rate** | Số sự kiện nhật ký được tiếp nhận mỗi giây | `events_accepted` / thời gian | 05 |
| **Database connections** | Kết nối Postgres đang mở | Supabase dashboard / `pg_stat_activity` (không đo được từ k6) | theo dõi trong 03, 06, 07 |

1.000 người dùng đồng thời **không** có nghĩa 1.000 request/giây: người dùng thật đọc màn hình giữa các thao tác.
1.000 người *đang đăng nhập cùng lúc* là một bài toán khác (Test 4) với 1.000 người *duy trì phiên* (Test 3).

Kiến trúc hiện tại: web gọi Supabase qua **HTTP (supabase-js → PostgREST/GoTrue)**, không mở kết nối Postgres trực tiếp.
Vì vậy số instance Next.js không làm tăng số kết nối DB; kết nối do pool của Supabase quản lý và phải được theo dõi phía Supabase.

## 3. Hai tầng kiểm thử

| Tầng | Đường đi của request | Chứng minh được | Không chứng minh được |
|---|---|---|---|
| **A — app tier** | k6 → Next.js (proxy, SSR, data source) [→ Supabase nếu `DATA_MODE=supabase`] | Năng lực render/điều phối của web, phân quyền điều hướng, endpoint telemetry | Ở `DATA_MODE=demo`: **không có DB** → không nói gì về Postgres, RLS, pool |
| **B — data tier** | k6 → Supabase Auth / PostgREST / RPC trực tiếp | Độ trễ đăng nhập, chi phí truy vấn có RLS, ghi qua DB function | Chi phí render của Next.js |

Nghiệm thu 1.000 người dùng cần **tầng A ở `DATA_MODE=supabase` trên staging** (đường đi đầy đủ như người dùng thật), bổ sung bằng tầng B
để tách nguyên nhân khi có điểm nghẽn. Server Actions (ghi nghiệp vụ trên web) không gọi trực tiếp được bằng k6 → ghi nghiệp vụ
được đo ở tầng B qua RPC cùng hàm DB mà Server Action gọi (`create_maintenance_request`, …) trên tài khoản kiểm thử.

## 4. Mô hình tải từng bài

Giả định chung: think time ngẫu nhiên 3–8 s (trung bình 5,5 s); độ trễ trang ~0,3 s.

| # | Bài | Mô hình | Phép tính tải |
|---|---|---|---|
| 1 | **Smoke** | 10 VU × 1 phút; tầng B thêm 2 VU × 3 vòng (đăng nhập, 2 lần đọc PostgREST, 1 RPC ghi) | ~2 RPS — chỉ để kiểm tra script, phiên, mọi nhóm trang |
| 2 | **Normal** | 100 VU × 10 phút, cùng hành trình như Test 3 | ≈ 100 × 0,21 ≈ **21 RPS** |
| 3 | **Target** | 0→100 (2 ph) → 500 (3 ph) → 1.000 (3 ph) → **giữ 1.000 trong 15 ph** → 0 | xem bên dưới |
| 4 | **Login burst** | arrival-rate: ¼ đỉnh (1 ph) → ½ đỉnh (1 ph) → đỉnh `LOGIN_PEAK_RATE` (mặc định 20 lượt/s, 2 ph) → 1 lượt/s hồi phục (2 ph); mỗi lượt một tài khoản khác | đỉnh 20 lượt/s ≈ 1.000 lượt trong 50 s; so với kịch bản "1.000 người đăng nhập trong 5 phút đầu giờ" ≈ 3,3 lượt/s → dư 6 lần |
| 5 | **Log ingestion** | 1.000 VU; mỗi VU sinh 1 sự kiện / 5 s, gom lô 5 sự kiện → gửi 1 request / 25 s; 5% lô gửi lại nguyên `event_id`; retry backoff mũ + jitter (tối đa 3 lần) | 1.000 × 1/5 = **200 sự kiện/s** = 40 request/s (+5% gửi trùng có chủ đích) |
| 6 | **Stress** | +500 VU mỗi 4 phút (1 ph tăng + 3 ph giữ) tới `STRESS_MAX` (mặc định 3.000), rồi về 100 VU trong 5 ph | ghi timeline 30 s/khoảng để xác định VU bắt đầu tăng trễ / phát sinh lỗi |
| 7 | **Soak** | 300 VU trong 2 giờ (cấu hình được) | ≈ 63 RPS liên tục; tìm rò rỉ bộ nhớ/kết nối, backlog tăng dần, bảng log phình |

**Test 3 — phép tính:** hành trình chủ nhà ≈ 4,8 trang/vòng (tổng quan, phòng, hóa đơn, chi tiết hóa đơn, 50% người thuê, 30% thanh toán),
mỗi trang + think ≈ 5,8 s → ≈ 28 s/vòng + 1 lô telemetry. Một VU ≈ (4,8 + 1) / 28 ≈ **0,21 request/s** →
1.000 VU ≈ **≈ 210 RPS** vào Next.js (≈ 170 trang + ≈ 36 lô telemetry ≈ 180 sự kiện/s).
Mỗi trang dashboard gọi nhiều truy vấn Supabase (trang Tổng quan ≈ 8 truy vấn song song) → tải phía PostgREST ước tính **gấp 3–5 lần**
(≈ 600–1.000 request/s) — đây là con số cần theo dõi ở Supabase, không phải ở k6.
Tỷ lệ persona: 70% phía chủ nhà (trong đó 10% MANAGER), 25% người thuê, 5% quản trị — chỉnh bằng `MIX_OWNER`, `MIX_TENANT`.

## 5. Ngưỡng nghiệm thu (cấu hình sẵn trong script)

| Chỉ số | Metric k6 | Ngưỡng |
|---|---|---|
| Người dùng đồng thời | `vus` | 1.000 duy trì ≥ 15 phút |
| API/trang đọc | `read_latency` | p95 ≤ 800 ms · p99 ≤ 1.500 ms |
| API ghi | `write_latency` | p95 ≤ 1.000 ms · p99 ≤ 2.000 ms |
| Đăng nhập | `login_latency` | p95 ≤ 2.000 ms |
| Lỗi HTTP 5xx | `http_5xx` | < 1% |
| Lỗi đăng nhập do hệ thống | `login_system_errors` | < 1% (429 đếm riêng ở `login_rate_limited`) |
| Check nghiệp vụ | `checks` | > 99% (gồm "không bị đẩy về /login", "không có trang lỗi") |
| Sự kiện đã xác nhận bị mất | `events_unacknowledged` + đối chiếu DB | 0 |
| Ghi trùng sự kiện | `events_duplicates` khớp số gửi lại; đếm DB theo `load_run_id` | 0 bản ghi trùng |
| Cạn kết nối DB | Supabase dashboard | 0 lần |
| Rò rỉ dữ liệu giữa chủ nhà | bộ QA bảo mật + `npm run db:validate` chạy lại sau tải | 0 |

Đối chiếu không mất / không trùng (Test 5): sau khi chạy, đếm số bản ghi sự kiện có `props->>'load_run_id' = '<RUN_ID>'` trong bảng telemetry
(tên bảng và cột xem `docs/LOGGING_ARCHITECTURE.md`). Kết quả phải **bằng** `events_accepted` và **không có** `event_id` lặp.

## 6. Môi trường hợp lệ cho nghiệm thu

Kết quả chỉ có giá trị kèm cấu hình. Ghi vào `LOAD_TEST_REPORT.md` cho mỗi lần chạy:

| Hạng mục | Cần ghi |
|---|---|
| Web | Nền tảng (Vercel/VPS), số instance, vCPU/RAM, region, phiên bản build (commit) |
| Supabase | Gói, compute size, region, chế độ pool (Supavisor transaction/session hoặc dedicated pooler), max connections, cấu hình rate limit Auth |
| Máy chạy k6 | vCPU/RAM, vị trí mạng, phiên bản k6; một máy k6 có giới hạn (CPU, cổng, rate limit theo IP của Supabase Auth) — 1.000 VU nên chạy trên máy ≥ 4 vCPU hoặc chia nhiều máy |
| Dữ liệu | Số chủ nhà / phòng / hóa đơn seed trên staging (nên gần thực tế: ví dụ 200 chủ nhà × 50 phòng × 12 tháng hóa đơn) |
| Thời điểm | Giờ bắt đầu/kết thúc để đối chiếu với biểu đồ giám sát |

Không hợp lệ cho nghiệm thu: chạy web và k6 trên cùng một laptop; `next dev`; `DATA_MODE=demo`; staging dùng chung tài nguyên với production.

## 7. Thứ tự thực hiện

1. **Smoke** (A, rồi B) — script, phiên, tài khoản kiểm thử đúng.
2. **Normal 100 VU** — đường cơ sở (baseline) độ trễ.
3. **Login burst** — tìm giới hạn Auth và rate limit trước khi chạy tải người dùng.
4. **Log ingestion** — xác nhận đường ghi sự kiện chịu 200 sự kiện/s, không mất/trùng.
5. **Target 1.000 VU × 15 phút** — bài nghiệm thu chính.
6. **Stress** — chỉ sau khi Target đạt; trên staging riêng, có phê duyệt.
7. **Soak** — chạy ngoài giờ.
8. Sau mỗi lần tối ưu: chạy lại bài liên quan, ghi **trước/sau** vào báo cáo. Không xóa lần chạy thất bại khỏi báo cáo.

Sau Test 3/6: chạy lại bộ QA bảo mật (`frontend/web/tests/e2e/qa/security.spec.ts`) và kiểm tra cách ly trên staging để chứng minh tải không làm lộ dữ liệu chéo.

## 8. Tiêu chí hoàn thành

`VERIFIED FOR 1,000 CONCURRENT USERS` chỉ khi đồng thời: (1) Test 3 hoàn thành đủ 1.000 VU × 15 phút trên staging ghi rõ cấu hình;
(2) mọi ngưỡng mục 5 đạt; (3) không lỗi nghiêm trọng xác thực/phân quyền; (4) không rò rỉ dữ liệu giữa chủ nhà; (5) Test 5 ổn định,
(6) 0 sự kiện đã xác nhận bị mất; (7) không cạn CPU/RAM/kết nối DB; (8) chức năng nghiệp vụ chính vẫn hoạt động; (9) có báo cáo thực tế.
Nếu chưa đạt: phân tích điểm nghẽn (timeline + giám sát DB), sửa phạm vi nhỏ nhất, chạy lại, ghi kết quả trước/sau.

## 9. Giới hạn đã biết của bộ kiểm thử

- Tầng A ở chế độ Supabase cần cookie phiên do `tools/make-session-cookies.mjs` tạo — **chưa chạy thử** vì chưa có Supabase project.
- Tầng B dùng quy ước REST công khai của Supabase (`/auth/v1/token`, `/rest/v1`) — xác minh với tài liệu Supabase trước lần chạy đầu.
- k6 không thực thi JavaScript phía trình duyệt: đo tải server, không đo thời gian hiển thị trên máy người dùng (dùng Lighthouse/Web Vitals riêng).
- Rate limit theo IP của Supabase Auth sẽ chặn login burst từ một máy k6 — kết quả 429 là hành vi bảo vệ đúng, báo cáo riêng.
