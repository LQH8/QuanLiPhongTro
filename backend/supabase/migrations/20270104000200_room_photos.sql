-- Room photos on the public vacancy link — owner workflow batch 2, part 2
-- docs/DATABASE_DESIGN.md §rooms, §property_listings · skills supabase-expert / multi-tenant-security
--
-- rooms.photo_paths: up to 6 files of the private bucket `room-photos`, {owner_id}/{room_id}/{uuid}.jpg, first = cover.
-- Visitors can open a photo only while its room is on an open link (link on, room vacant, landlord not locked): the
-- storage policy asks the same question as get_public_listing(), so closing the link or renting the room hides the
-- photos too. A photo taken off the room is not readable by visitors even before the file itself is removed.
--
-- Rollback: restore get_public_listing(text) from 20261229000100; drop the four room_photos_* storage policies and
--   private.is_public_room_photo(text); alter table public.rooms drop column photo_paths (after emptying the bucket).

alter table public.rooms add column if not exists photo_paths text[] not null default '{}';
alter table public.rooms drop constraint if exists rooms_photo_paths_check;
alter table public.rooms add constraint rooms_photo_paths_check check (cardinality(photo_paths) <= 6);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('room-photos', 'room-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function private.is_public_room_photo(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.rooms r
      join public.property_listings l on l.property_id = r.property_id and l.is_active
      join public.properties p on p.id = r.property_id and p.status = 'active'
     where r.id = private.object_room(p_name) and r.owner_id = private.object_owner(p_name)
       and p_name = any (r.photo_paths) and r.status = 'vacant' and r.archived_at is null
       and not private.owner_is_locked(r.owner_id)
  );
$$;
revoke all on function private.is_public_room_photo(text) from public;
grant execute on function private.is_public_room_photo(text) to anon, authenticated, service_role;

drop policy if exists room_photos_select on storage.objects;
create policy room_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'room-photos' and private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER']));
drop policy if exists room_photos_public on storage.objects;
create policy room_photos_public on storage.objects for select to anon, authenticated
  using (bucket_id = 'room-photos' and private.is_public_room_photo(name));
drop policy if exists room_photos_insert on storage.objects;
create policy room_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'room-photos' and private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER'])
    -- the room must belong to the owner named in the first segment
    and exists (select 1 from public.rooms r where r.id = private.object_room(name) and r.owner_id = private.object_owner(name))
  );
drop policy if exists room_photos_delete on storage.objects;
create policy room_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'room-photos' and private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER']));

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
        'deposit', r.deposit_amount, 'maxOccupants', r.max_occupants, 'amenities', to_jsonb(r.amenities),
        'photos', to_jsonb(r.photo_paths)
      ) order by r.base_rent_amount, r.code)
      from public.rooms r join public.buildings b on b.id = r.building_id
      where r.property_id = l.property_id and r.status = 'vacant' and r.archived_at is null
    ), '[]'::jsonb))
  from public.property_listings l
  join public.properties p on p.id = l.property_id
  where l.slug = p_slug and l.is_active and p.status = 'active' and not private.owner_is_locked(l.owner_id);
$$;
