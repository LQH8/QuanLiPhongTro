-- ════════════════════════════════════════════════════════════════════════════
-- Public vacancy link + viewing requests ("Cho thuê phòng trống")
--
--  • property_listings: one link per khu trọ, OFF until the landlord turns it on. The slug is random, not secret.
--  • viewing_requests: a visitor's name + phone + wished time. Personal data: only OWNER/MANAGER read it, rows older
--    than 180 days are erased by the nightly job (purge_old_viewing_requests), and the table is deliberately NOT audited (audit_logs
--    is append-only and would keep the phone numbers after erasure).
--  • Visitors (anon) never touch the tables: get_public_listing / request_viewing return and accept only the fields
--    below. Limits: 3 requests per phone per landlord per 24h, 30 per link per 24h (the web adds a per-IP limit).
-- ════════════════════════════════════════════════════════════════════════════

create table public.property_listings (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references public.profiles (id) on delete restrict,
  property_id    uuid not null unique,
  slug           text not null unique check (slug ~ '^[0-9a-f]{16}$'),
  is_active      boolean not null default false,
  contact_phone  text not null check (contact_phone ~ '^(0|\+84)[0-9]{9,10}$'),
  intro          text check (char_length(intro) <= 500),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete cascade
);
create trigger set_updated_at before update on public.property_listings
  for each row execute function private.set_updated_at();
create trigger audit after insert or update or delete on public.property_listings
  for each row execute function private.audit_row();

create table public.viewing_requests (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references public.profiles (id) on delete restrict,
  listing_id     uuid not null,
  room_id        uuid not null,
  visitor_name   text not null check (char_length(visitor_name) between 1 and 80),
  visitor_phone  text not null check (visitor_phone ~ '^0[35789][0-9]{8}$'),
  preferred_at   timestamptz not null,
  note           text check (char_length(note) <= 300),
  status         text not null default 'new' check (status in ('new', 'confirmed', 'done', 'cancelled')),
  consent_at     timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (owner_id, listing_id) references public.property_listings (owner_id, id) on delete cascade,
  foreign key (owner_id, room_id) references public.rooms (owner_id, id) on delete cascade
);
create index viewing_requests_owner_idx on public.viewing_requests (owner_id, created_at desc);
create index viewing_requests_listing_idx on public.viewing_requests (listing_id, created_at desc);
create index viewing_requests_room_idx on public.viewing_requests (room_id);
create trigger set_updated_at before update on public.viewing_requests
  for each row execute function private.set_updated_at();

alter table public.property_listings enable row level security;
alter table public.viewing_requests enable row level security;
create policy property_listings_select on public.property_listings for select to authenticated
  using (owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[]));
create policy viewing_requests_select on public.viewing_requests for select to authenticated
  using (owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[]));
create policy viewing_requests_update on public.viewing_requests for update to authenticated
  using (owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[]))
  with check (owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[]));
revoke all on public.property_listings, public.viewing_requests from anon, authenticated;
grant select on public.property_listings, public.viewing_requests to authenticated;
grant update (status) on public.viewing_requests to authenticated;
grant all on public.property_listings, public.viewing_requests to service_role;

-- ── landlord: switch the link on/off, contact phone, short intro ────────────
create or replace function public.save_property_listing(p_property_id uuid, p_active boolean, p_phone text, p_intro text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_slug text;
begin
  select owner_id into v_owner from public.properties where id = p_property_id and status = 'active';
  if v_owner is null or not private.has_owner_access(v_owner, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  insert into public.property_listings as l (owner_id, property_id, slug, is_active, contact_phone, intro)
  values (v_owner, p_property_id, encode(extensions.gen_random_bytes(8), 'hex'), p_active, p_phone, nullif(trim(p_intro), ''))
  on conflict (property_id) do update
    set is_active = excluded.is_active, contact_phone = excluded.contact_phone, intro = excluded.intro
  returning l.slug into v_slug;
  return v_slug;
end;
$$;

-- ── visitor: vacant rooms of one open link; null when the link is unknown or off ─
create or replace function public.get_public_listing(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', p.name, 'address', p.address, 'ward', p.ward, 'district', p.district, 'province', p.province,
    'phone', l.contact_phone, 'intro', l.intro,
    'rooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'code', r.code, 'building', b.name, 'area', r.area_m2, 'rent', r.base_rent_amount,
        'deposit', r.deposit_amount, 'maxOccupants', r.max_occupants, 'amenities', to_jsonb(r.amenities)
      ) order by r.base_rent_amount, r.code)
      from public.rooms r join public.buildings b on b.id = r.building_id
      where r.property_id = l.property_id and r.status = 'vacant' and r.archived_at is null
    ), '[]'::jsonb))
  from public.property_listings l
  join public.properties p on p.id = l.property_id
  where l.slug = p_slug and l.is_active and p.status = 'active' and not private.owner_is_locked(l.owner_id);
$$;

create or replace function public.request_viewing(
  p_slug text, p_room_id uuid, p_name text, p_phone text, p_preferred_at timestamptz, p_note text, p_consent boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l public.property_listings;
  v_code text;
  v_name text := trim(coalesce(p_name, ''));
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_phone text := regexp_replace(coalesce(p_phone, ''), '^\+84', '0');
begin
  if p_consent is not true then
    raise exception 'CONSENT_REQUIRED' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 80 or v_phone !~ '^0[35789][0-9]{8}$' or char_length(v_note) > 300
     or p_preferred_at is null or p_preferred_at < now() or p_preferred_at > now() + interval '60 days' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  -- the row lock serialises requests on one link, so the counts below cannot be raced
  select l.* into v_l from public.property_listings l join public.properties p on p.id = l.property_id
   where l.slug = p_slug and l.is_active and p.status = 'active' and not private.owner_is_locked(l.owner_id) for update of l;
  if not found then
    raise exception 'LISTING_NOT_FOUND' using errcode = 'P0001';
  end if;
  select code into v_code from public.rooms
   where id = p_room_id and property_id = v_l.property_id and status = 'vacant' and archived_at is null;
  if not found then
    raise exception 'ROOM_NOT_VACANT' using errcode = 'P0001';
  end if;

  delete from public.viewing_requests where owner_id = v_l.owner_id and created_at < now() - interval '180 days';

  if (select count(*) from public.viewing_requests
       where owner_id = v_l.owner_id and visitor_phone = v_phone and created_at > now() - interval '1 day') >= 3
     or (select count(*) from public.viewing_requests
       where listing_id = v_l.id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'VIEWING_LIMIT' using errcode = 'P0001';
  end if;

  insert into public.viewing_requests (owner_id, listing_id, room_id, visitor_name, visitor_phone, preferred_at, note)
  values (v_l.owner_id, v_l.id, p_room_id, v_name, v_phone, p_preferred_at, v_note);
  -- no name or phone here: notifications outlive the 180-day erasure
  perform private.notify(v_l.owner_id, v_l.owner_id, 'viewing_request', 'Có khách hẹn xem phòng ' || v_code,
    'Khách muốn xem lúc ' || to_char(p_preferred_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY') || '. Mở mục Cho thuê phòng trống để gọi lại.',
    jsonb_build_object('roomId', p_room_id));
end;
$$;

-- ── nightly job (service role) ──────────────────────────────────────────────
create or replace function public.purge_old_viewing_requests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.viewing_requests where created_at < now() - interval '180 days';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.purge_old_viewing_requests() from public, anon, authenticated;
grant execute on function public.purge_old_viewing_requests() to service_role;

revoke execute on function public.save_property_listing(uuid, boolean, text, text) from public, anon;
grant execute on function public.save_property_listing(uuid, boolean, text, text) to authenticated, service_role;
revoke execute on function public.get_public_listing(text),
  public.request_viewing(text, uuid, text, text, timestamptz, text, boolean) from public;
grant execute on function public.get_public_listing(text),
  public.request_viewing(text, uuid, text, text, timestamptz, text, boolean) to anon, authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- ROLLBACK (manual, reviewed): drop function public.request_viewing(text, uuid, text, text, timestamptz, text, boolean),
--   public.get_public_listing(text), public.purge_old_viewing_requests(), public.save_property_listing(uuid, boolean, text, text);
--   drop table public.viewing_requests, public.property_listings.
-- ────────────────────────────────────────────────────────────────────────────
