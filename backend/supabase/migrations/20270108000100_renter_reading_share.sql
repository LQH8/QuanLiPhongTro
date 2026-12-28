-- Homi — 20270108000100: a renter sees only their own share of a month's meter reading
-- docs/DATABASE_DESIGN.md §utility_readings · skill multi-tenant-security
--
-- A room has one reading per meter and month. In the month somebody moves in or out, that row also covers the other
-- renter's usage, and RLS can only show or hide whole rows. So renters no longer read the table: they call
-- my_utility_readings(), which cuts the first and last month to the values taken on the move days (meter_handovers),
-- the same split the invoices use (backend/api/src/mutations/meter-split.ts).
--
-- §1 my_utility_readings()   my months in my rooms, cut to my share
-- §2 readings_select         landlord side only
--
-- Rollback: restore readings_select from 20261230000100; drop function public.my_utility_readings().

-- ── §1 ──────────────────────────────────────────────────────────────────────────────────────────────────
--   first month  starts at my move-in value, else at the move-out value of the renter before me in that month
--   last month   ends at my move-out value; without one the month belongs to whoever moved in after me → not shown
--   no value was taken on the move day → the row stays whole: that is also what the invoice charges
create or replace function public.my_utility_readings()
returns setof public.utility_readings
language sql stable security definer
set search_path = ''
as $$
  with stays as (
    select distinct on (c.id)
           c.id as contract_id, c.room_id, c.start_date, c.end_date, c.status <> 'active' as ended,
           date_trunc('month', c.start_date::timestamp)::date as from_period,
           coalesce(ct.left_at, case when c.status = 'active' then 'infinity'::date else c.end_date end) as to_date
      from public.rental_contracts c
      join public.contract_tenants ct on ct.contract_id = c.id
      join public.tenants t on t.id = ct.tenant_id
     where t.user_id = (select auth.uid())
       and c.status <> 'draft'
     order by c.id, ct.left_at desc nulls first
  ),
  parts as (
    select r.id, s.contract_id, r.meter_reset, r.previous_value, r.current_value,
           case when r.period = s.from_period then coalesce(
             (select h.reading_value from public.meter_handovers h
               where h.contract_id = s.contract_id and h.utility_type = r.utility_type and h.kind = 'move_in'),
             (select h.reading_value from public.meter_handovers h
               where h.room_id = s.room_id and h.utility_type = r.utility_type and h.kind = 'move_out'
                 and h.contract_id <> s.contract_id and h.read_on between r.period and s.start_date
               order by h.read_on desc, h.created_at desc limit 1)
           ) end as starts_at,
           case when s.ended and r.period = date_trunc('month', s.end_date::timestamp)::date then
             (select h.reading_value from public.meter_handovers h
               where h.contract_id = s.contract_id and h.utility_type = r.utility_type and h.kind = 'move_out')
           end as ends_at,
           s.ended and r.period = date_trunc('month', s.end_date::timestamp)::date and exists (
             select 1 from public.rental_contracts n
              where n.room_id = s.room_id and n.id <> s.contract_id and n.status <> 'draft'
                and n.start_date >= s.end_date and n.start_date < r.period + interval '1 month'
           ) as shared_end
      from stays s
      join public.utility_readings r on r.room_id = s.room_id and r.period >= s.from_period and r.period <= s.to_date
  ),
  -- two contracts of mine in the same month (a renewal) give one row again
  mine as (
    select p.id,
           min(coalesce(p.starts_at, p.previous_value)) as first_value,
           max(coalesce(p.ends_at, p.current_value)) as last_value,
           bool_or(p.meter_reset and p.ends_at is null) as swapped,
           bool_or(p.starts_at is not null or p.ends_at is not null) as cut
      from parts p
     where p.ends_at is not null or not p.shared_end
     group by p.id
  )
  select (jsonb_populate_record(r, jsonb_build_object(
           'previous_value', m.first_value,
           -- a month reading taken before my starting value: I have used nothing yet
           'current_value', case when m.swapped then m.last_value else greatest(m.last_value, m.first_value) end,
           'meter_reset', m.swapped,
           'photo_path', case when m.cut then null else r.photo_path end
         ))).*
    from mine m
    join public.utility_readings r on r.id = m.id;
$$;
revoke all on function public.my_utility_readings() from public, anon;
grant execute on function public.my_utility_readings() to authenticated;

-- ── §2 ──────────────────────────────────────────────────────────────────────────────────────────────────
drop policy if exists readings_select on public.utility_readings;
create policy readings_select on public.utility_readings for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or room_id = any ((select private.staff_room_ids())::uuid[])
  );
