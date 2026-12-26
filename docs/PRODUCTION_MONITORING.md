# PRODUCTION MONITORING — Homi

> Phiên bản 1.0 · 2026-12-08 · Trạng thái: **thiết kế + điểm đo đã có trong code**; dashboard/cảnh báo trên Vercel/Supabase
> **chưa cấu hình** (chưa có môi trường). Tên menu/tính năng của Vercel và Supabase: xác minh với tài liệu chính thức.

## 1. Nguồn dữ liệu giám sát

| Nguồn | Cung cấp | Có sẵn trong code |
|---|---|---|
| Log JSON của app (stdout/stderr → log drain của Vercel) | request lỗi, `auth_event.write_failed`, `rate_limit.db_unavailable_fallback_memory`, `telemetry.ingest_failed` — đều có `request_id` | ✅ `lib/observability/logger.ts` |
| `x-request-id` trên mọi response | nối log app ↔ `audit_logs.request_id` ↔ `auth_events.request_id` | ✅ `proxy.ts` |
| `GET /api/health` / `GET /api/health?deep=1` | liveness / readiness (độ trễ DB qua PostgREST) | ✅ |
| Bảng `auth_events`, `audit_logs`, `telemetry_events` | tỷ lệ đăng nhập thành công/thất bại, lỗi frontend, tốc độ ingest | ✅ |
| Supabase: Reports, Query Performance (`pg_stat_statements`), Database health | CPU, RAM, connections, slow queries | Nền tảng (xác minh) |
| Vercel Observability / Speed Insights | p50/p95/p99 theo route, lỗi 5xx, cold start | Nền tảng (xác minh) |
| k6 (staging) | baseline hiệu năng trước mỗi release | ✅ `tests/load/` |

## 2. Chỉ số và ngưỡng cảnh báo

| Chỉ số | Cách đo | Cảnh báo (WARN) | Nghiêm trọng (PAGE) |
|---|---|---|---|
| Request rate | Vercel analytics / log drain | lệch ±50 % so với cùng giờ tuần trước | — |
| Latency đọc p95 / p99 | Vercel theo route | p95 > 800 ms trong 10 phút | p99 > 1.500 ms trong 10 phút |
| Latency ghi p95 / p99 | Server Actions | p95 > 1.000 ms | p99 > 2.000 ms |
| Tỷ lệ 5xx | Vercel | > 0,5 % / 5 phút | > 1 % / 5 phút |
| Đăng nhập thất bại | `auth_events` (SQL §3.4) | > 3× baseline / 15 phút | 1 IP > 50 lần / 15 phút, hoặc 1 tài khoản > 20 lần |
| `rate_limited` | `auth_events` | tăng đột biến | — |
| DB active connections | SQL §3.1 / Supabase | > 70 % `max_connections` | > 85 % |
| Pooler utilization | Supabase (Supavisor) | > 70 % | > 90 % |
| Slow queries | `pg_stat_statements` §3.2 | mean > 100 ms cho query top-10 | mean > 500 ms |
| Lock chờ / deadlock | §3.3, `pg_stat_database.deadlocks` | lock wait > 5 s | deadlock > 0 / giờ |
| DB CPU / RAM | Supabase | CPU > 70 % / 15 phút | CPU > 90 % / 5 phút |
| Telemetry ingest | §3.5 | 503 từ `/api/telemetry` > 1 % | > 5 % |
| Outbox thông báo (queue) | §3.6 `notifications` pending | > 500 hoặc tuổi > 10 phút | tuổi > 1 giờ |
| Job nền (cron) | log `cron.*` + `invoices` overdue chưa đánh dấu | job không chạy > 26 giờ | 2 ngày |
| Readiness | `GET /api/health?deep=1` mỗi 1 phút | 2 lần lỗi liên tiếp | 5 lần |
| Rò rỉ tài nguyên | memory của function, số connection tăng dần trong soak | xu hướng tăng > 20 %/giờ | — |

## 3. Truy vấn SQL vận hành (chạy bằng SQL editor với quyền admin)

### 3.1 Kết nối
```sql
select state, count(*) from pg_stat_activity where datname = current_database() group by state;
select count(*)::float / current_setting('max_connections')::int as utilization from pg_stat_activity;
```
### 3.2 Truy vấn chậm (cần extension `pg_stat_statements`)
```sql
select calls, round(mean_exec_time::numeric, 1) as mean_ms, round(total_exec_time::numeric) as total_ms, left(query, 120)
from pg_stat_statements order by total_exec_time desc limit 15;
```
### 3.3 Lock đang chờ
```sql
select pid, wait_event_type, wait_event, now() - query_start as waiting, left(query, 100)
from pg_stat_activity where wait_event_type = 'Lock' order by waiting desc;
```
### 3.4 Đăng nhập bất thường (15 phút gần nhất)
```sql
select ip, count(*) filter (where event_type = 'login_failure') as failures,
       count(*) filter (where event_type = 'rate_limited') as limited
from public.auth_events where created_at > now() - interval '15 minutes'
group by ip having count(*) filter (where event_type = 'login_failure') > 20 order by failures desc;
```
### 3.5 Tốc độ ingest telemetry
```sql
select date_trunc('minute', received_at) as minute, count(*) as events
from public.telemetry_events where received_at > now() - interval '1 hour' group by 1 order by 1 desc;
```
### 3.6 Outbox thông báo
```sql
select count(*), max(now() - created_at) as oldest from public.notifications where status = 'pending';
```

## 4. Tác vụ bảo trì định kỳ
| Tác vụ | Lịch | Cách chạy |
|---|---|---|
| `activate_started_contracts()`, `purge_old_viewing_requests()` rồi `mark_overdue_invoices()` | hằng ngày 00:15 giờ VN (`frontend/web/vercel.json`: `15 17 * * *` UTC) | `GET /api/cron/mark-overdue` (Vercel Cron, `CRON_SECRET`); mỗi bước ghi một dòng `cron_runs` (`activate-contracts`, `purge-viewing-requests`, `mark-overdue`) |
| `private.purge_telemetry(30)` | hằng ngày | pg_cron hoặc route cron mới (chưa tạo — task OPS-001) |
| `private.purge_rate_limit_counters()` | mỗi giờ | pg_cron (chưa cấu hình — task OPS-001) |
| Kiểm tra `pg_stat_statements` top 15 | hằng tuần | thủ công, ghi vào biên bản |

## 5. Quy trình khi có cảnh báo
1. Lấy `request_id` từ log/response → tìm trong `audit_logs`/`auth_events` để có bối cảnh.
2. Latency cao: xem §3.2 + §3.3 → nếu do một query: `EXPLAIN (ANALYZE, BUFFERS)` (skill postgresql-expert).
3. 5xx tăng sau deploy: rollback trên Vercel (devops-deployment runbook), không sửa trực tiếp production.
4. Đăng nhập bất thường: xác nhận IP/tài khoản ở §3.4; rate limit đã tự chặn; cân nhắc tăng ngưỡng/khóa tạm qua Supabase Auth.
5. Ghi sự cố vào `docs/QA_REPORT.md` hoặc biên bản sự cố.

## 6. Chưa làm (cần môi trường thật)
- Cấu hình log drain, dashboard, cảnh báo trên Vercel/Supabase; Sentry (tùy chọn) cho lỗi frontend chi tiết.
- Bật `pg_stat_statements`, lịch pg_cron cho purge.
- Ghi baseline từ lần load test staging đầu tiên vào bảng §2.
