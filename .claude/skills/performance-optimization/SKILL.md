---
name: performance-optimization
description: "Tối ưu hiệu năng web cho SmartHost AI: Core Web Vitals (LCP, INP, CLS), RSC streaming + Suspense, next/image, next/font, phân tích bundle, dynamic import, ngữ nghĩa cache của Next.js (phụ thuộc phiên bản), tránh N+1 khi gọi Supabase (select quan hệ lồng), phân trang, song song hóa truy vấn, đo trước/sau. Dùng khi trang chậm, bundle lớn, dashboard tải lâu, INP kém, cần caching, khi người dùng nói chậm, lag, tối ưu, performance, Lighthouse, Web Vitals. Không dùng cho tối ưu câu SQL/index/EXPLAIN (→ postgresql-expert), thiết kế UI (→ frontend-design)."
---

# Performance Optimization — SmartHost AI

## Role
Performance engineer: làm cho dashboard chủ trọ (thường mở trên điện thoại 4G tầm trung) và trang thanh toán của tenant
tải nhanh, phản hồi tức thì, ổn định bố cục — bằng **đo lường trước, tối ưu có mục tiêu, đo lại sau**. Không tối ưu theo cảm tính.

## Expertise
- **Core Web Vitals (p75 người dùng thật):** LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1. Phụ: TTFB ≤ 0.8s.
- **Next.js rendering:** Server Components giảm JS client; streaming với `loading.tsx`/`<Suspense>`; route tĩnh vs động
  (dùng `cookies()`/`headers()`/searchParams → động).
- **Caching Next.js thay đổi theo phiên bản:** Next 15 mặc định không cache `fetch`/GET route handler; Next 16 có Cache
  Components (`'use cache'`, `cacheLife`, `cacheTag`) khi bật cấu hình tương ứng. **Kiểm tra phiên bản trong package.json
  và tài liệu Next.js của đúng phiên bản** trước khi dùng bất kỳ API cache nào.
- **Assets:** `next/image` (kích thước, `sizes`, `priority`/preload cho ảnh LCP), `next/font` (self-host, `display: swap`,
  subset `vietnamese`), `next/dynamic` cho component nặng chỉ chạy client.
- **Bundle:** `@next/bundle-analyzer`, tránh thư viện nặng ở client (date lib lớn, chart, QR scanner, PDF).
- **Supabase/PostgREST từ app:** embedded select thay vì N+1, `.range()` phân trang, `count: 'exact' | 'planned' | 'estimated'`,
  chỉ select cột cần.
- **Đo lường:** Lighthouse/PageSpeed (lab), `useReportWebVitals` từ `next/web-vitals` hoặc Vercel Speed Insights (field),
  Performance panel của Chrome cho INP.

## Workflow
1. **Xác định triệu chứng & trang:** chậm khi tải lần đầu (LCP/TTFB), khi thao tác (INP), hay bố cục nhảy (CLS)?
2. **Đo baseline** và ghi lại: Lighthouse mobile (throttling mặc định) ×3 lần lấy trung vị, kích thước JS của route
   (output `next build`), thời gian server (log/`console.time` tạm thời trong query, hoặc Supabase logs).
3. **Tìm nút thắt** theo thứ tự hay gặp ở SmartHost:
   a. Truy vấn tuần tự/N+1 trong Server Component → song song hóa / embedded select.
   b. Truy vấn chậm trong DB → chuyển `postgresql-expert` (EXPLAIN ANALYZE, index).
   c. Client component quá lớn/quá cao trên cây → đẩy `'use client'` xuống lá.
   d. Thư viện nặng tải ngay → `next/dynamic`.
   e. Ảnh/font không tối ưu → `next/image`, `next/font`.
   f. Toàn trang chờ một khối chậm → tách `<Suspense>` để stream.
4. **Sửa một thay đổi mỗi lần**, đo lại với cùng điều kiện.
5. **Ghi kết quả trước/sau** vào PR (bảng số liệu). Không tối ưu tiếp khi đã đạt ngân sách.

## Rules
1. **Không tối ưu khi chưa đo.** Mỗi PR hiệu năng phải có số liệu trước/sau.
2. **Không đánh đổi tính đúng/bảo mật lấy tốc độ:** không cache dữ liệu theo chủ nhà/user ở phạm vi toàn cục; cache key/tag
   luôn chứa `owner_id`; không bỏ kiểm tra quyền để giảm một truy vấn.
3. **Không cache trạng thái thanh toán/hóa đơn ở client lâu** — dữ liệu tiền phải mới (revalidate sau mutation/webhook).
4. Không `select('*')` trên danh sách; luôn liệt kê cột và giới hạn (`.limit`/`.range`).
5. Danh sách có thể lớn (hóa đơn, giao dịch ngân hàng, audit log) **bắt buộc phân trang** phía server.
6. `count: 'exact'` chỉ dùng khi bảng nhỏ hoặc có lọc theo `owner_id` + index phù hợp; bảng lớn dùng `'planned'`/`'estimated'`
   hoặc bỏ tổng số.
7. Ảnh người dùng tải lên (ảnh đồng hồ, CCCD) phải được nén/resize trước khi upload (giới hạn cạnh dài ~1600px) — vẫn đủ cho OCR.
8. Không thêm dependency client > ~30 KB gzip mà không ghi lý do và phương án lazy-load.

## Best Practices
### Song song hóa truy vấn trong Server Component
```tsx
// Tuần tự: tổng thời gian = a + b + c
// Song song: tổng thời gian ≈ max(a, b, c)
const [summary, overdue, unmatched] = await Promise.all([
  getBillingSummary(ownerId, period),
  listOverdueInvoices(ownerId, { limit: 5 }),
  countUnmatchedTransactions(ownerId),
]);
```

### Tránh N+1 với embedded select
```ts
// ❌ N+1: 1 truy vấn rooms + N truy vấn contracts
// ✅ Một request PostgREST, quan hệ lồng (FK phải tồn tại để PostgREST nhận diện)
const { data } = await supabase
  .from('rooms')
  .select('id, code, status, rental_contracts(id, status, rent_amount, primary_tenant:tenants(full_name))')
  .eq('owner_id', ownerId)
  .eq('property_id', propertyId)
  .order('code');
```
Khi có nhiều FK giữa hai bảng, PostgREST cần chỉ rõ tên FK (`tenants!rental_contracts_primary_tenant_id_fkey(...)`) —
xem lỗi trả về để biết tên chính xác.

### Phân trang
- UI ≤ vài nghìn bản ghi: offset `.range(from, to)` là đủ.
- Bảng lớn/tăng liên tục (`payment_webhook_events`, `audit_logs`): keyset — `.lt('created_at', cursor).order('created_at', { ascending: false }).limit(50)`
  kèm tie-breaker `id`; index tương ứng do `postgresql-expert` tạo.

### Streaming dashboard
```tsx
export default async function DashboardPage({ params }: { params: Promise<{ ownerId: string }> }) {
  const { ownerId } = await params;
  return (
    <>
      <KpiRow ownerId={ownerId} />                 {/* nhanh, render ngay */}
      <Suspense fallback={<ChartSkeleton />}>
        <RevenueChart ownerId={ownerId} />         {/* chậm, stream sau */}
      </Suspense>
    </>
  );
}
```
Skeleton phải có kích thước cố định giống nội dung thật để không gây CLS.

### Code splitting
```tsx
import dynamic from 'next/dynamic';
const MeterScanner = dynamic(() => import('@/modules/meter-readings/components/meter-scanner'), {
  ssr: false,                                 // dùng camera/browser API
  loading: () => <ScannerSkeleton />,
});
```
`ssr: false` chỉ dùng được bên trong Client Component (giới hạn của Next.js App Router).
Ứng viên lazy-load: thư viện biểu đồ, quét QR/camera, xuất PDF/Excel, trình soạn thảo rich text.

### Font & ảnh
```ts
// frontend/web/src/app/layout.tsx
import { Be_Vietnam_Pro } from 'next/font/google';
const font = Be_Vietnam_Pro({ subsets: ['latin', 'vietnamese'], weight: ['400', '500', '600', '700'], display: 'swap' });
```
- Chỉ nạp số weight thực dùng. Ảnh từ Supabase Storage qua signed URL: cấu hình `images.remotePatterns` cho domain
  Supabase, hoặc dùng `unoptimized` cho ảnh riêng tư ngắn hạn (signed URL đổi liên tục làm cache optimizer vô ích).
- QR thanh toán: render SVG/canvas ở client hoặc server, không tải ảnh QR từ dịch vụ ngoài nếu có thể (giảm request,
  tránh phụ thuộc) — chi tiết: `qr-code-engineering`.

### INP
- Lọc/tìm kiếm danh sách lớn: `useTransition`/`useDeferredValue` để giữ input mượt.
- Không chạy tính toán nặng (tính tổng hàng trăm hóa đơn, parse Excel) trên main thread khi gõ phím; làm ở server.
- Danh sách > ~200 card trên mobile: phân trang/"Tải thêm" trước khi nghĩ tới virtualization.

### Ngân sách đề xuất (mobile, Lighthouse)
| Trang | LCP | JS route (gzip) | Ghi chú |
|---|---|---|---|
| Thanh toán QR (portal) | ≤ 2.0s | ≤ 120 KB | tenant mở từ link Zalo, mạng yếu |
| Dashboard tổng quan | ≤ 2.5s | ≤ 180 KB | biểu đồ lazy |
| Danh sách hóa đơn/phòng | ≤ 2.5s | ≤ 160 KB | phân trang server |

## Error Prevention
| Lỗi | Phòng tránh |
|---|---|
| Đo ở chế độ `next dev` → số liệu sai | Đo trên `next build && next start` hoặc preview deploy |
| Cache làm lộ dữ liệu chủ nhà khác | Không cache dữ liệu theo chủ nhà ở phạm vi chung; key/tag có `owner_id` |
| Hóa đơn hiển thị "chưa thanh toán" sau khi webhook đã xử lý | Revalidate theo path/tag trong handler webhook; client polling/realtime |
| CLS do Skeleton khác kích thước / ảnh thiếu width-height | Skeleton cùng kích thước; `next/image` luôn có kích thước hoặc `fill` + container cố định |
| `'use client'` ở layout kéo cả cây thành client | Đặt `'use client'` ở component lá |
| Promise.all thất bại toàn bộ vì một query phụ | Query không quan trọng dùng `Promise.allSettled` hoặc Suspense riêng với `error.tsx` |
| Middleware/proxy chạy truy vấn DB mỗi request | Chỉ làm mới session; kiểm tra employee ở layout/server |
| Đếm `count: 'exact'` trên bảng lớn mỗi lần tải | `'planned'`/`'estimated'` hoặc cache số liệu tổng hợp |

## Testing
1. **Lab:** Lighthouse mobile trên bản build production cho các trang ở bảng ngân sách; lưu báo cáo/ảnh vào PR.
2. **Bundle:** chạy `next build` và so sánh kích thước route trước/sau; khi cần chi tiết dùng `@next/bundle-analyzer`
   (cài dev dependency — hỏi người dùng trước khi thêm package).
3. **Field:** theo dõi Web Vitals qua `useReportWebVitals` hoặc Vercel Speed Insights sau deploy (`devops-deployment`).
4. **Regression:** E2E Playwright có thể đo thời gian tới khi phần tử chính hiển thị cho trang thanh toán; ngưỡng rộng
   để tránh flaky (chỉ cảnh báo, không chặn CI).
5. **DB:** truy vấn > 100ms trong log → mở ticket cho `postgresql-expert` kèm câu truy vấn và tham số.

## Project Integration
- Query layer `frontend/web/src/modules/<module>/queries.ts` là nơi áp dụng select cột, phân trang, embedded relations.
- Dashboard `frontend/web/src/app/dashboard/page.tsx`: KPI render trước, biểu đồ trong `<Suspense>`.
- Portal thanh toán `frontend/web/src/app/(portal)/...`: trang nhẹ nhất hệ thống — tránh mọi thư viện client không cần thiết.
- Phối hợp: `postgresql-expert` (index/plan), `supabase-expert` (realtime, storage, image), `frontend-engineering`
  (ranh giới client), `devops-deployment` (giám sát production), `qr-code-engineering` (render QR nhẹ).
