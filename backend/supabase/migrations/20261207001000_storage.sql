-- SmartHost AI — 1000: private storage buckets + object policies
-- Object path convention: {owner_id}/{entity}/{uuid}.{ext}. The first segment decides access.
-- Nothing is public: files are served through short-lived signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('meter-photos',           'meter-photos',           false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('maintenance-photos',     'maintenance-photos',     false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('tenant-documents',       'tenant-documents',       false, 5242880, array['image/jpeg', 'image/png', 'application/pdf']),
  ('verification-documents', 'verification-documents', false, 5242880, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

create or replace function private.object_owner(p_name text)
returns uuid
language sql immutable
set search_path = ''
as $$
  select private.try_uuid((storage.foldername(p_name))[1]);
$$;

-- meter photos: owner-side users who can record readings
create policy meter_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'meter-photos' and private.has_owner_access(private.object_owner(name)));
create policy meter_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'meter-photos' and private.has_owner_access(private.object_owner(name)));

-- maintenance photos: owner-side users and that owner's tenants
create policy maintenance_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'maintenance-photos'
    and (private.has_owner_access(private.object_owner(name)) or private.is_tenant_of_owner(private.object_owner(name)))
  );
create policy maintenance_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'maintenance-photos'
    and (private.has_owner_access(private.object_owner(name)) or private.is_tenant_of_owner(private.object_owner(name)))
  );

-- tenant identity documents (CCCD, contract scans): OWNER/MANAGER only — never STAFF, never other tenants
create policy tenant_documents_select on storage.objects for select to authenticated
  using (bucket_id = 'tenant-documents' and private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER']));
create policy tenant_documents_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'tenant-documents' and private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER']));
create policy tenant_documents_delete on storage.objects for delete to authenticated
  using (bucket_id = 'tenant-documents' and private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER']));

-- owner verification documents: the OWNER and platform admins
create policy verification_documents_select on storage.objects for select to authenticated
  using (
    bucket_id = 'verification-documents'
    and (private.object_owner(name) = (select auth.uid()) or private.is_super_admin())
  );
create policy verification_documents_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'verification-documents' and private.object_owner(name) = (select auth.uid()));
