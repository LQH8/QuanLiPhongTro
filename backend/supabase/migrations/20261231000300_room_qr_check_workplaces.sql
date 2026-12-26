-- Homi — 20261231000300: is this printed room QR still in use; the workplaces of an employee
-- docs/DATABASE_DESIGN.md · skill multi-tenant-security
--
-- §1 room_qr_is_valid(hash)   the public page /r/<token> tells a revoked or unknown code from a real one
-- §2 my_workplaces()          every landlord the signed-in employee works for, so they can choose one

-- ════════════════════════════════════════════════════════════════════════════
-- §1 The caller must already hold the token (256 random bits; only its sha256 is stored). Answers yes/no, never which
--    room or landlord.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.room_qr_is_valid(p_token_hash text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.room_qr_codes q
      join public.rooms r on r.id = q.room_id
     where q.token_hash = p_token_hash
       and q.revoked_at is null
       and (q.expires_at is null or q.expires_at > now())
       and r.archived_at is null
  );
$$;
revoke all on function public.room_qr_is_valid(text) from public;
grant execute on function public.room_qr_is_valid(text) to anon, authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════════
-- §2 Access itself is unchanged: RLS already covers every active employment. Same order as current_session_context():
--    earliest accepted first. profiles RLS hides the landlord's row from employees, hence a function with the name only.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.my_workplaces()
returns table (owner_id uuid, owner_name text, role text, locked boolean)
language sql stable security definer
set search_path = ''
as $$
  select e.owner_id, coalesce(nullif(trim(p.full_name), ''), 'Chủ nhà'), e.role, p.locked_at is not null
    from public.employees e
    join public.profiles p on p.id = e.owner_id
   where e.user_id = (select auth.uid()) and e.status = 'active'
   order by e.joined_at asc nulls last, e.id asc;
$$;
revoke all on function public.my_workplaces() from public, anon;
grant execute on function public.my_workplaces() to authenticated;

-- ROLLBACK (manual, reviewed): drop function public.room_qr_is_valid(text), public.my_workplaces();
