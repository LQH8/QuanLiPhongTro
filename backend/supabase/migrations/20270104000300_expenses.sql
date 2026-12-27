-- Landlord's own costs, for "Lãi / lỗ" in Báo cáo — owner workflow batch 2, part 3
-- docs/DATABASE_DESIGN.md §expenses · skills database-architect / multi-tenant-security
--
-- One row = one cost the landlord paid (input electricity / water, internet, wages…). property_id null = shared by every
-- khu trọ. Finance rows are never edited or deleted: a wrong one is voided with a reason and typed again.
-- Repair costs are NOT copied here: the report reads maintenance_requests.cost_amount directly.
-- OWNER / MANAGER only; STAFF and renters read nothing. Writes go through the two functions (audited by trigger).
--
-- Rollback: drop function public.record_expense(uuid, uuid, uuid, text, bigint, date, text), public.void_expense(uuid, text);
--   drop table public.expenses.

create table if not exists public.expenses (
  id           uuid primary key,
  owner_id     uuid not null references public.profiles (id) on delete restrict,
  property_id  uuid,
  category     text not null check (category in ('utilities', 'internet', 'repair', 'cleaning', 'salary', 'lease', 'tax', 'other')),
  amount       bigint not null check (amount > 0 and amount <= 100000000000),
  spent_on     date not null,
  note         text check (note is null or char_length(note) <= 300),
  created_by   uuid references public.profiles (id) on delete set null,
  voided_at    timestamptz,
  voided_by    uuid references public.profiles (id) on delete set null,
  void_reason  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete restrict,
  check ((voided_at is null) = (void_reason is null))
);
create index if not exists expenses_owner_spent_idx on public.expenses (owner_id, spent_on desc);
create index if not exists expenses_property_idx on public.expenses (property_id) where property_id is not null;

drop trigger if exists set_updated_at on public.expenses;
create trigger set_updated_at before update on public.expenses for each row execute function private.set_updated_at();
drop trigger if exists audit on public.expenses;
create trigger audit after insert or update or delete on public.expenses for each row execute function private.audit_row();

alter table public.expenses enable row level security;
drop policy if exists expenses_select on public.expenses;
create policy expenses_select on public.expenses for select to authenticated
  using (owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[]));
revoke all on public.expenses from anon, authenticated;
grant select on public.expenses to authenticated;
grant all on public.expenses to service_role;

-- p_id comes from the form: sending the same form twice records the cost once
create or replace function public.record_expense(
  p_id uuid, p_owner_id uuid, p_property_id uuid, p_category text, p_amount bigint, p_spent_on date, p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  -- has_owner_access() is true for any account on its own id: only a real landlord id may own costs
  if p_owner_id is null or not private.has_owner_access(p_owner_id, array['OWNER', 'MANAGER'])
     or not exists (select 1 from public.user_roles where user_id = p_owner_id and role = 'OWNER') then
    perform private.forbid();
  end if;
  if p_property_id is not null
     and not exists (select 1 from public.properties where id = p_property_id and owner_id = p_owner_id) then
    perform private.forbid();
  end if;
  if p_id is null or p_amount is null or p_amount <= 0 or p_amount > 100000000000
     or p_category is null or p_category not in ('utilities', 'internet', 'repair', 'cleaning', 'salary', 'lease', 'tax', 'other')
     or p_spent_on is null or p_spent_on > private.today_vn() or p_spent_on < date '2000-01-01'
     or char_length(coalesce(p_note, '')) > 300 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  insert into public.expenses (id, owner_id, property_id, category, amount, spent_on, note, created_by)
  values (p_id, p_owner_id, p_property_id, p_category, p_amount, p_spent_on, nullif(trim(coalesce(p_note, '')), ''), (select auth.uid()))
  on conflict (id) do nothing;
  select owner_id into v_owner from public.expenses where id = p_id;
  if v_owner is distinct from p_owner_id then
    perform private.forbid();
  end if;
  return p_id;
end;
$$;

create or replace function public.void_expense(p_expense_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.expenses;
begin
  select * into v_e from public.expenses where id = p_expense_id for update;
  if not found or not private.has_owner_access(v_e.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_e.voided_at is not null then return v_e.id; end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 1 and 500 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  update public.expenses set voided_at = now(), voided_by = (select auth.uid()), void_reason = trim(p_reason) where id = v_e.id;
  return v_e.id;
end;
$$;
revoke all on function public.record_expense(uuid, uuid, uuid, text, bigint, date, text), public.void_expense(uuid, text) from public, anon;
grant execute on function public.record_expense(uuid, uuid, uuid, text, bigint, date, text), public.void_expense(uuid, text) to authenticated, service_role;
