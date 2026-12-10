-- SmartHost AI — 1100: explicit privileges (do not rely on platform defaults) + reference data

-- Tables: RLS decides rows; grants decide which commands are even possible.
revoke all on all tables in schema public from anon;
grant select on public.subscription_plans to anon;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Defense in depth: these tables change only through SECURITY DEFINER functions / triggers.
revoke insert, update, delete on
  public.payments,
  public.payment_webhook_events,
  public.audit_logs,
  public.invoices,
  public.invoice_items,
  public.rental_contracts,
  public.contract_tenants,
  public.user_roles,
  public.subscriptions
from authenticated;
revoke delete on public.profiles, public.properties, public.buildings, public.floors, public.rooms,
  public.tenants, public.services, public.utility_readings, public.maintenance_requests, public.owner_verifications,
  public.notifications, public.subscription_plans
from authenticated;

-- Notifications: recipients may only mark as read.
revoke update on public.notifications from authenticated;
grant update (read_at, status) on public.notifications to authenticated;

-- Functions: nothing is executable by anon; Postgres grants EXECUTE to PUBLIC by default — undo that.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
-- backend-only entry points
revoke execute on function public.mark_overdue_invoices() from authenticated;

-- ── reference data: subscription plans (needed in every environment) ─────
insert into public.subscription_plans
  (code, name, description, price_monthly_amount, price_yearly_amount, max_properties, max_rooms, max_employees,
   ai_monthly_quota, features, is_active, sort_order)
values
  ('free', 'Miễn phí', 'Cho chủ trọ mới bắt đầu.', 0, 0, 1, 10, 0, 20,
   array['Quản lý phòng & người thuê', 'Hóa đơn điện nước', 'QR thanh toán'], true, 1),
  ('pro', 'Chuyên nghiệp', 'Tự động hóa thu tiền cho nhiều khu trọ.', 299000, 2990000, 5, 100, 5, 500,
   array['Mọi tính năng gói Miễn phí', 'Đối soát tự động qua SePay', 'OCR chỉ số điện nước', 'Quản lý nhân viên'], true, 2),
  ('business', 'Doanh nghiệp', 'Cho chuỗi nhà trọ và căn hộ dịch vụ.', 799000, 7990000, null, null, null, 3000,
   array['Mọi tính năng gói Chuyên nghiệp', 'Không giới hạn phòng', 'Trợ lý AI nâng cao', 'Hỗ trợ ưu tiên'], true, 3)
on conflict (code) do nothing;

-- private helpers created after 0600 also need EXECUTE for policy evaluation (schema usage limits who can reach them)
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
