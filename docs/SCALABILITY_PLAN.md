# SCALABILITY PLAN — SmartHost AI

> Phiên bản 1.0 · 2026-12-08 · Mục tiêu: 1.000 người dùng đồng thời (nghiệm thu), mở rộng 5.000–10.000 khi nâng tài nguyên.
> **Trạng thái: CHƯA KIỂM CHỨNG trên staging** — các con số dưới đây là mô hình tính toán để định cỡ và để đối chiếu với
> kết quả k6, không phải kết quả đo. Kết quả thực tế: [LOAD_TEST_REPORT.md](LOAD_TEST_REPORT.md).

## 1. Kiến trúc hiện tại và vì sao nó mở rộng được

```
Người dùng ─▶ Vercel (Next.js, nhiều instance, stateless) ─HTTP─▶ Supabase API gateway ─▶ PostgREST / GoTrue ─pool─▶ Postgres
                 │  proxy.ts: request id, kiểm tra JWT cục bộ (getClaims)                         ▲
                 └─ /api/telemetry, /api/webhooks/sepay ── service role (HTTP) ───────────────────┘
Mobile (Expo) ─HTTP─▶ Supabase trực tiếp (RLS)
```

| Nguyên tắc | Hiện trạng |
|---|---|
| Stateless backend | ✅ Phiên ở cookie Supabase (JWT); không lưu phiên trong RAM. Có thể chạy N instance sau load balancer (Vercel tự làm). Ngoại lệ có chủ đích: rate limit dự phòng trong RAM chỉ dùng khi DB không khả dụng / chế độ demo. |
| Không mở kết nối DB cho từng request | ✅ App **không** dùng driver Postgres; mọi truy vấn đi qua PostgREST (HTTP). Số instance app tăng **không** làm tăng số kết nối Postgres — PostgREST giữ pool cố định. |
| Instance dừng/khởi động lại | ✅ Không có trạng thái cần di chuyển; rate limit/counters ở DB; telemetry client tự retry; auth/audit ghi đồng bộ. |
| Không có điểm nghẽn một instance | ⚠️ Điểm đơn duy nhất là **Postgres** (một primary) — định cỡ theo §3, mở rộng đọc bằng read replica khi cần. |

### Lựa chọn kết nối Supabase (Direct / Shared Pooler / Dedicated Pooler)
| Workload | Chọn | Lý do |
|---|---|---|
| Web + mobile (supabase-js) | **Không chọn trực tiếp** — đi qua API gateway → PostgREST | PostgREST tự quản lý pool; serverless không giữ kết nối dài |
| Migration, `supabase db push`, công cụ admin | Direct connection (hoặc Session pooler nếu mạng chỉ có IPv4) | Cần session đầy đủ, chạy ít |
| Script/serverless dùng driver Postgres (nếu sau này có, ví dụ worker) | **Transaction pooler** (Supavisor) | Nhiều kết nối ngắn hạn |
| Lưu lượng lớn, cần cô lập | Dedicated pooler (gói trả phí) | Khi shared pooler thành nghẽn — chỉ quyết định sau load test |
Tên cổng/chế độ và giới hạn kết nối theo gói compute: **xác minh với tài liệu Supabase**. Không tự tăng pool khi chưa tính
`max_connections` của instance.

## 2. Mô hình tải (để định cỡ)

| Đại lượng | Công thức | 1.000 user | 5.000 | 10.000 |
|---|---|---|---|---|
| Request trang (app) | users ÷ think time 5,5 s | ≈ 180 req/s | ≈ 900 | ≈ 1.800 |
| Request PostgREST | trang × ~3,5 truy vấn/trang (dashboard 8, danh sách 1–3) | ≈ 650 req/s | ≈ 3.300 | ≈ 6.500 |
| Đăng nhập (burst sáng thứ Hai) | 10 % user trong 1 phút | ≈ 1,7/s (đỉnh 10/s) | ≈ 8/s (50) | ≈ 17/s (100) |
| Telemetry | 1 batch/user/2 phút (thực tế) · kịch bản kiểm thử 200 sự kiện/s | ≈ 8–10 req/s | ≈ 40–50 | ≈ 80–100 |
| Ghi nghiệp vụ | ~5 % request | ≈ 9/s | ≈ 45 | ≈ 90 |

**Hệ quả:** điểm nghẽn sẽ là **số truy vấn PostgREST trên mỗi trang** và CPU Postgres (RLS + tổng hợp), không phải app tier.
Ưu tiên tối ưu §4.2 trước khi tăng phần cứng.

## 3. Định cỡ theo bậc (giả thuyết — chốt bằng load test)

| Bậc | App (Vercel) | Supabase compute | Thay đổi kiến trúc cần có |
|---|---|---|---|
| Dev/đồ án | Hobby/Pro | Free/Micro | — |
| **1.000 user** | Pro, autoscale mặc định | Small–Medium (chốt sau k6) | §4.1 (đã làm) + §4.2 (dashboard RPC) nếu k6 cho thấy cần |
| 5.000 user | Pro | Large + Dedicated pooler | §4.2, §4.3 bắt buộc; read replica cho báo cáo/admin |
| 10.000 user | Pro/Enterprise | XL + read replica | partition `telemetry_events`/`audit_logs`; queue (pgmq) cho telemetry; cache dashboard ngắn hạn theo owner |
Tên/giới hạn gói: xác minh với bảng giá Vercel/Supabase tại thời điểm triển khai.

## 4. Kế hoạch tối ưu (theo thứ tự, mỗi bước đo trước–sau)

### 4.1 Đã triển khai (2026-12-08)
| Hạng mục | Tác động |
|---|---|
| `proxy.ts` dùng `getClaims()` thay `getUser()`; bỏ refresh session cho `/api/*` | bỏ **1 lời gọi mạng tới Supabase Auth cho mỗi request trang** (với signing key bất đối xứng) — giảm tải GoTrue và độ trễ mọi trang |
| Rate limit chia sẻ qua Postgres (`rate_limit_hit`, bảng UNLOGGED) | chống brute-force/spam không cần Redis; 1 câu lệnh/lần kiểm tra |
| Telemetry batch + 1 INSERT/batch + idempotent | 200 sự kiện/s → ~10 INSERT/s |
| Request id xuyên suốt app → DB | chẩn đoán điểm nghẽn theo request |
| Health check liveness/readiness | cho load balancer/giám sát |
| Phân trang nội bộ vượt giới hạn 1.000 dòng của PostgREST + benchmark RLS | xem [PERFORMANCE_ARCHITECTURE.md](PERFORMANCE_ARCHITECTURE.md) §3 |

### 4.2 Tiếp theo — chỉ làm khi số đo xác nhận
1. **Dashboard 1 RPC**: `owner_dashboard(owner_id)` thay 8 truy vấn song song → giảm ~7 round-trip/trang tổng quan.
2. **Phân trang phía server** cho danh sách lớn (hóa đơn, thanh toán, nhật ký): `range()` + `count: 'estimated'`; tổng tiền tính bằng
   SQL aggregate thay vì cộng trong TypeScript. (Thay đổi hợp đồng `SmartHostDataSource` → cần phối hợp Antigravity.)
3. **Cache** dữ liệu công khai, ít đổi: bảng giá (`subscription_plans`) và cấu hình nền tảng — cache dùng chung an toàn vì không chứa
   dữ liệu riêng; invalidation khi admin đổi gói (`revalidateTag`). **Không** cache dữ liệu theo chủ nhà giữa các tài khoản; không
   dùng cache thay kiểm tra quyền. Danh mục địa điểm/tiện ích hiện là dữ liệu tĩnh trong code — không cần cache.
### 4.3 Khi vượt 5.000 user
Read replica cho báo cáo/admin; partition bảng log theo tháng; pgmq cho telemetry; cân nhắc cache dashboard theo owner 30–60 s
(khóa gồm `owner_id`, chỉ phía server).

## 5. Chống quá tải

| Cơ chế | Trạng thái |
|---|---|
| Rate limit IP / tài khoản / đăng nhập / đăng ký / quên mật khẩu / telemetry / webhook | ✅ (`lib/observability/rate-limit.ts`) |
| Supabase Auth có rate limit riêng cho đăng nhập/email | Nền tảng — cấu hình trong dashboard (xác minh) |
| Giới hạn kích thước request | ✅ telemetry 32 KB, webhook 64 KB (kiểm `Content-Length` trước khi đọc) |
| HTTP status phù hợp + `Retry-After` | ✅ 429/503 |
| Backpressure telemetry | ✅ client queue có giới hạn, 429/503 → retry có jitter |
| Ưu tiên request quan trọng | Thanh toán/webhook không đi chung đường với telemetry; telemetry bị chặn trước (429) thay vì nghiệp vụ |
| Không mất dữ liệu nghiệp vụ đã xác nhận | Ghi nghiệp vụ là transaction Postgres; chỉ trả thành công sau commit |

## 6. Tiêu chí nghiệm thu
Theo [LOAD_TEST_PLAN.md](LOAD_TEST_PLAN.md). Chỉ ghi **VERIFIED FOR 1,000 CONCURRENT USERS** khi bài 03 (1.000 VU ≥ 15 phút) trên
**staging có cấu hình được ghi rõ** đạt mọi ngưỡng và không có rò rỉ dữ liệu chéo. Hiện tại: **NOT VERIFIED** (chưa có staging).
