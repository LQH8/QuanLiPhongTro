-- Homi — 20261216000900: Supabase Realtime for invoice status (portal flips to "Đã thanh toán" without reloading)
-- docs/DATABASE_DESIGN.md §6
--
-- Realtime `postgres_changes` only streams tables that are in the `supabase_realtime` publication, and it checks the
-- subscriber's SELECT policy for every change (RLS is applied with the subscriber's JWT). invoices_select
-- (20261208000300) already limits a renter to the non-draft invoices of their own contracts and periods, so no policy
-- change is needed: a renter can only ever receive events for invoices they could read anyway.
-- Only `invoices` is published (not payments / webhook events). The client listens for UPDATE on one invoice id.
--
-- Supabase creates the publication on every project; local PGlite validation does not, so create it when missing.

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'invoices'
  ) then
    alter publication supabase_realtime add table public.invoices;
  end if;
end;
$$;

-- ROLLBACK (manual, reviewed): alter publication supabase_realtime drop table public.invoices;
