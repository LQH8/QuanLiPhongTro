# Checklist & Template tạo bảng mới

## Checklist
- [ ] Tên bảng số nhiều, snake_case; đã đối chiếu `domain-model.md`
- [ ] `id uuid primary key default gen_random_uuid()`
- [ ] `owner_id uuid not null references public.profiles(id) on delete restrict`
- [ ] `unique (owner_id, id)` nếu bảng sẽ là cha của bảng khác (để làm FK kép)
- [ ] FK tới bảng cùng tenant là FK kép `(owner_id, x_id)`
- [ ] `created_at`, `updated_at` + trigger `set_updated_at`
- [ ] Tiền `bigint` + check `>= 0`; trạng thái `text` + check
- [ ] Unique/partial unique cho quy tắc nghiệp vụ (kỳ, mã, số)
- [ ] Index: `(owner_id, <cột lọc/sắp xếp chính>)`, mọi FK không nằm ở đầu index khác
- [ ] `alter table ... enable row level security;` + policy (multi-tenant-security)
- [ ] Bảng tài chính: audit trigger, không có policy DELETE, FK `on delete restrict`
- [ ] PII: tối thiểu hóa, không lưu CCCD dạng rõ
- [ ] `comment on table/column` cho cột khó hiểu
- [ ] `supabase db reset` OK · `supabase gen types` · pgTAP test · cập nhật `domain-model.md`

## Template
```sql
-- backend/supabase/migrations/<timestamp>_create_utility_readings.sql
create table public.utility_readings (
  id              uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references public.profiles(id) on delete restrict,
  room_id         uuid not null,
  service_id      uuid not null,
  period          date not null,
  previous_value  numeric(12,2) not null,
  current_value   numeric(12,2) not null,
  meter_reset     boolean not null default false,
  photo_path      text,
  source          text not null default 'manual',
  ocr_confidence  real,
  confirmed_by    uuid references auth.users(id),
  confirmed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint fk_utility_readings_room    foreign key (owner_id, room_id)    references public.rooms(owner_id, id),
  constraint fk_utility_readings_service foreign key (owner_id, service_id) references public.services(owner_id, id),
  constraint uq_utility_readings_room_service_period unique (room_id, service_id, period),
  constraint ck_utility_readings_period_first_day check (extract(day from period) = 1),
  constraint ck_utility_readings_source check (source in ('manual', 'ocr')),
  constraint ck_utility_readings_monotonic check (meter_reset or current_value >= previous_value),
  constraint ck_utility_readings_confidence check (ocr_confidence is null or ocr_confidence between 0 and 1)
);

create index idx_utility_readings_org_period on public.utility_readings (owner_id, period desc);
create index idx_utility_readings_service on public.utility_readings (service_id);

create trigger trg_utility_readings_updated_at
  before update on public.utility_readings
  for each row execute function public.set_updated_at();

alter table public.utility_readings enable row level security;
-- Policies: xem ../../multi-tenant-security/references/rls-patterns.md

comment on column public.utility_readings.period is 'Kỳ chỉ số, luôn là ngày 1 của tháng';
```

## Trigger `set_updated_at` (migration nền, tạo một lần)
```sql
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
```

## Migration thay đổi trạng thái (check constraint)
```sql
alter table public.invoices drop constraint ck_invoices_status;
alter table public.invoices add constraint ck_invoices_status
  check (status in ('draft','issued','partially_paid','paid','overdue','void'));
```
Thêm giá trị mới an toàn; xóa giá trị phải chắc chắn không còn dòng dùng giá trị đó (kiểm tra trước).

## Backfill theo lô
```sql
-- Chạy lặp tới khi 0 dòng; tránh khóa bảng lâu
update public.tenants r
set id_number_last4 = right(x.legacy_id_number, 4)
from (select id, legacy_id_number from public.tenants
      where id_number_last4 is null and legacy_id_number is not null limit 1000) x
where r.id = x.id;
```
