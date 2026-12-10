# Onboarding, Plan Limits & Jobs — mẫu tham chiếu

## 1. Onboarding chủ nhà (nguyên tử)
Mô hình: mỗi OWNER là một `profiles` có vai trò `OWNER` trong `user_roles`; `owner_id` = `profiles.id`.
Không có bảng tổ chức. Tên hàm thật theo `backend/supabase/migrations` — dưới đây là mẫu.
```sql
create or replace function public.handle_new_owner()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_free uuid;
begin
  if v_user is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  insert into public.user_roles (user_id, role) values (v_user, 'OWNER')
  on conflict (user_id, role) do nothing;

  select id into v_free from public.subscription_plans where code = 'free' and is_active;
  insert into public.subscriptions (owner_id, plan_id, status, current_period_start, current_period_end)
  select v_user, v_free, 'active', now(), now() + interval '100 years'
  where not exists (select 1 from public.subscriptions s where s.owner_id = v_user and s.status in ('trialing','active'));

  insert into public.services (owner_id, name, code, unit, pricing_type, unit_price_amount) values
    (v_user, 'Wi-Fi',       'wifi',  'tháng', 'fixed',      100000),
    (v_user, 'Vệ sinh, rác', 'trash', 'người', 'per_person', 30000)
  on conflict do nothing;
end;
$$;

revoke execute on function public.handle_new_owner() from anon, public;
grant execute on function public.handle_new_owner() to authenticated;
```
Đơn giá mặc định chỉ là gợi ý để chủ trọ sửa. Điện/nước cấu hình ở `utility_rates`, không phải `services`.

## 2. Giới hạn gói — nguồn duy nhất là `subscription_plans`
Cột giới hạn: `max_properties`, `max_rooms`, `max_employees`, `ai_monthly_quota` (null = không giới hạn).
```sql
create or replace function private.current_plan(p_owner_id uuid)
returns public.subscription_plans
language sql stable security definer set search_path = ''
as $$
  select p.* from public.subscriptions s
  join public.subscription_plans p on p.id = s.plan_id
  where s.owner_id = p_owner_id and s.status in ('trialing','active')
  order by s.current_period_end desc limit 1;
$$;

create or replace function private.enforce_room_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int;
begin
  select (private.current_plan(new.owner_id)).max_rooms into v_limit;
  -- khóa theo chủ nhà để hai insert đồng thời không cùng vượt giới hạn
  perform pg_advisory_xact_lock(hashtext('room_limit:' || new.owner_id::text));
  if v_limit is not null and
     (select count(*) from public.rooms r where r.owner_id = new.owner_id) >= v_limit then
    raise exception 'PLAN_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger trg_rooms_plan_limit before insert on public.rooms
  for each row execute function private.enforce_room_limit();
```
Tương tự cho `properties` (`max_properties`) và `employees` (`max_employees`).

## 3. Đếm usage AI/OCR
Schema hiện tại chưa có bảng usage. Khi làm quota AI: tính từ `ai_messages` theo tháng (giờ VN) hoặc thêm bảng
`usage_counters (owner_id, metric, period, value, unique (owner_id, metric, period))` bằng migration mới + cập nhật
`packages/types`. Đếm nguyên tử:
```sql
insert into public.usage_counters (owner_id, metric, period, value)
values ($1, 'ai_messages', date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh')::date, 1)
on conflict (owner_id, metric, period)
do update set value = public.usage_counters.value + excluded.value
returning value;
```
So sánh với `ai_monthly_quota` trước khi gọi dịch vụ AI tốn phí (ai-engineering).

## 4. Cron
### Vercel Cron (`vercel.json`) — giờ UTC
```json
{
  "crons": [
    { "path": "/api/cron/generate-invoices", "schedule": "5 17 * * *" },
    { "path": "/api/cron/mark-overdue",      "schedule": "15 17 * * *" },
    { "path": "/api/cron/send-notifications", "schedule": "*/15 * * * *" }
  ]
}
```
Vercel gửi header `Authorization: Bearer <CRON_SECRET>` khi biến môi trường `CRON_SECRET` được đặt (xác minh với tài
liệu Vercel hiện hành). Gói Hobby có giới hạn tần suất cron — kiểm tra trước khi dùng `*/15`.

### pg_cron (chạy thuần SQL trong DB)
```sql
select cron.schedule('mark-overdue', '15 17 * * *', $$
  update public.invoices set status = 'overdue'
  where status in ('issued','partially_paid')
    and due_date < (now() at time zone 'Asia/Ho_Chi_Minh')::date
$$);
```
Chọn pg_cron cho job thuần SQL; Vercel Cron cho job cần code TS (tính hóa đơn bằng `calc.ts`, gửi thông báo).

### Khung route cron
```ts
// frontend/web/src/app/api/cron/generate-invoices/route.ts
import { safeEqual } from '@/lib/webhooks';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = req.headers.get('authorization') ?? '';
  if (!safeEqual(auth, `Bearer ${process.env.CRON_SECRET}`)) return new Response('Unauthorized', { status: 401 });
  const started = Date.now();
  const result = await runGenerateInvoicesForToday(); // admin client, lặp từng chủ nhà, try/catch từng hợp đồng
  console.info(JSON.stringify({ event: 'cron.generate_invoices', ...result, ms: Date.now() - started }));
  return Response.json(result); // { chủ nhà, created, skipped, failed }
}
```
Lỗi một hợp đồng không được làm dừng cả job; ghi `failed` + id để xử lý lại.

## 5. Outbox thông báo
1. Nghiệp vụ (phát hành hóa đơn) insert `notifications(status='pending', channel, recipient_user_id, payload)` trong cùng transaction.
2. Worker (`/api/cron/send-notifications`) lấy `pending` bằng `for update skip locked`, gửi, cập nhật `sent`/`failed`, tăng `attempts`, backoff.
3. Kênh:
   - In-app: chỉ cần bản ghi + realtime.
   - Email: nhà cung cấp transactional email (chọn khi triển khai, dùng SDK chính thức).
   - Zalo ZNS: cần Zalo Official Account, template được duyệt, chi phí theo tin — xác minh với tài liệu chính thức trước khi thiết kế.
4. Không đưa số CCCD/thông tin nhạy cảm vào nội dung thông báo.

## 6. Offboarding chủ nhà
1. Owner yêu cầu đóng → tài khoản chủ nhà bị tạm khóa (cơ chế: `subscriptions.status = 'cancelled'` + chặn ghi qua RLS/hàm; nếu cần cột trạng thái riêng → migration mới), thông báo thời hạn ân hạn (ví dụ 30 ngày) + link xuất dữ liệu.
2. Hết hạn: ẩn danh hóa PII người thuê (`tenants.full_name/phone/email` → giá trị ẩn danh, xóa file `tenant-documents`).
3. Dữ liệu tài chính giữ theo yêu cầu pháp lý/kế toán (xác minh thời hạn lưu trữ áp dụng).
4. Mọi bước cần phê duyệt thủ công và ghi `audit_logs`.
