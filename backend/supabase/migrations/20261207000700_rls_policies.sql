-- SmartHost AI — 0700: Row Level Security on EVERY public table.
-- Notation: "owner-side" = OWNER or active MANAGER/STAFF of that owner (private.has_owner_access).
-- Payments, invoices, contracts and audit logs have NO client write policies: they change only
-- through SECURITY DEFINER functions that re-check permissions (migration 0800).

alter table public.profiles               enable row level security;
alter table public.user_roles             enable row level security;
alter table public.subscription_plans     enable row level security;
alter table public.subscriptions          enable row level security;
alter table public.owner_verifications    enable row level security;
alter table public.employees              enable row level security;
alter table public.employee_assignments   enable row level security;
alter table public.properties             enable row level security;
alter table public.buildings              enable row level security;
alter table public.floors                 enable row level security;
alter table public.rooms                  enable row level security;
alter table public.room_qr_codes          enable row level security;
alter table public.tenants                enable row level security;
alter table public.rental_contracts       enable row level security;
alter table public.contract_tenants       enable row level security;
alter table public.services               enable row level security;
alter table public.room_services          enable row level security;
alter table public.utility_rates          enable row level security;
alter table public.utility_readings       enable row level security;
alter table public.bank_accounts          enable row level security;
alter table public.invoices               enable row level security;
alter table public.invoice_items          enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.payments               enable row level security;
alter table public.maintenance_requests   enable row level security;
alter table public.notifications          enable row level security;
alter table public.audit_logs             enable row level security;
alter table public.ai_conversations       enable row level security;
alter table public.ai_messages            enable row level security;

-- ── profiles / roles ──────────────────────────────────────────────────────
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_super_admin()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()));
-- no insert/update/delete: roles are granted by handle_new_user() and admin functions only

-- ── plans / subscriptions / verification ──────────────────────────────────
-- anon has no access to schema private, so its policy must not call private helpers
create policy plans_select_anon on public.subscription_plans for select to anon
  using (is_active);
create policy plans_select_authenticated on public.subscription_plans for select to authenticated
  using (is_active or (select private.is_super_admin()));
create policy plans_admin_insert on public.subscription_plans for insert to authenticated
  with check ((select private.is_super_admin()));
create policy plans_admin_update on public.subscription_plans for update to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (private.has_owner_access(owner_id, array['OWNER']) or (select private.is_super_admin()));

create policy verifications_select on public.owner_verifications for select to authenticated
  using (private.has_owner_access(owner_id, array['OWNER']) or (select private.is_super_admin()));
create policy verifications_insert_owner on public.owner_verifications for insert to authenticated
  with check (owner_id = (select auth.uid()) and status = 'pending' and reviewed_by is null);

-- ── employees ─────────────────────────────────────────────────────────────
create policy employees_select on public.employees for select to authenticated
  using (private.has_owner_access(owner_id) or user_id = (select auth.uid()));
create policy employees_insert on public.employees for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER']));
create policy employees_update on public.employees for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER']))
  with check (private.has_owner_access(owner_id, array['OWNER']));
create policy employees_delete on public.employees for delete to authenticated
  using (private.has_owner_access(owner_id, array['OWNER']) and status = 'invited');

create policy assignments_select on public.employee_assignments for select to authenticated
  using (private.has_owner_access(owner_id));
create policy assignments_insert on public.employee_assignments for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER']));
create policy assignments_delete on public.employee_assignments for delete to authenticated
  using (private.has_owner_access(owner_id, array['OWNER']));

-- ── properties / buildings / floors / rooms ──────────────────────────────
-- tenants may read the property / building / floor of the room they currently rent (address for the portal)
create or replace function private.my_room_locations()
returns table (property_id uuid, building_id uuid, floor_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select r.property_id, r.building_id, r.floor_id from public.rooms r where r.id in (select private.my_room_ids());
$$;

create policy properties_select on public.properties for select to authenticated
  using (
    private.can_access_property(owner_id, id)
    or id in (select l.property_id from private.my_room_locations() l)
    or (select private.is_super_admin())
  );
create policy properties_insert on public.properties for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
create policy properties_update on public.properties for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']))
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));

create policy buildings_select on public.buildings for select to authenticated
  using (
    private.can_access_property(owner_id, property_id)
    or id in (select l.building_id from private.my_room_locations() l)
    or (select private.is_super_admin())
  );
create policy buildings_insert on public.buildings for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
create policy buildings_update on public.buildings for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']))
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));

create policy floors_select on public.floors for select to authenticated
  using (
    exists (select 1 from public.buildings b where b.id = building_id and private.can_access_property(b.owner_id, b.property_id))
    or id in (select l.floor_id from private.my_room_locations() l)
  );
create policy floors_insert on public.floors for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
create policy floors_update on public.floors for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']))
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));

create policy rooms_select on public.rooms for select to authenticated
  using (
    private.can_access_property(owner_id, property_id)
    or id in (select private.my_room_ids())
    or (select private.is_super_admin())
  );
create policy rooms_insert on public.rooms for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
-- status 'occupied' is managed by contract functions; owner-side may edit details / maintenance status
create policy rooms_update on public.rooms for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']))
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));

create policy room_qr_select on public.room_qr_codes for select to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
create policy room_qr_insert on public.room_qr_codes for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
create policy room_qr_update on public.room_qr_codes for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']))
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));

-- ── tenants / contracts ───────────────────────────────────────────────────
create policy tenants_select on public.tenants for select to authenticated
  using (private.has_owner_access(owner_id) or id in (select private.my_tenant_ids()));
create policy tenants_insert on public.tenants for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
create policy tenants_update on public.tenants for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']))
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));

create policy contracts_select on public.rental_contracts for select to authenticated
  using (private.can_access_room(owner_id, room_id) or id in (select private.my_contract_ids()));
-- writes: create_rental_contract() / terminate_rental_contract() only

create policy contract_tenants_select on public.contract_tenants for select to authenticated
  using (private.has_owner_access(owner_id) or contract_id in (select private.my_contract_ids()));

-- ── services / utilities ──────────────────────────────────────────────────
create policy services_select on public.services for select to authenticated
  using (private.has_owner_access(owner_id));
create policy services_insert on public.services for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
create policy services_update on public.services for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']))
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));

create policy room_services_select on public.room_services for select to authenticated
  using (private.has_owner_access(owner_id) or room_id in (select private.my_room_ids()));
create policy room_services_insert on public.room_services for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
create policy room_services_update on public.room_services for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']))
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
create policy room_services_delete on public.room_services for delete to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));

create policy utility_rates_select on public.utility_rates for select to authenticated
  using (private.has_owner_access(owner_id));
create policy utility_rates_insert on public.utility_rates for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
create policy utility_rates_update on public.utility_rates for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']))
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));

create policy readings_select on public.utility_readings for select to authenticated
  using (private.can_access_room(owner_id, room_id) or room_id in (select private.my_room_ids()));
-- STAFF can record readings for rooms in their assigned properties
create policy readings_insert on public.utility_readings for insert to authenticated
  with check (private.can_access_room(owner_id, room_id) and recorded_by = (select auth.uid()));
create policy readings_update on public.utility_readings for update to authenticated
  using (private.can_access_room(owner_id, room_id))
  with check (private.can_access_room(owner_id, room_id));

-- ── bank accounts ─────────────────────────────────────────────────────────
-- Tenants may read their landlord's receiving account (needed to render the VietQR code).
create policy bank_accounts_select on public.bank_accounts for select to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']) or private.is_tenant_of_owner(owner_id));
create policy bank_accounts_insert on public.bank_accounts for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER']));
create policy bank_accounts_update on public.bank_accounts for update to authenticated
  using (private.has_owner_access(owner_id, array['OWNER']))
  with check (private.has_owner_access(owner_id, array['OWNER']));
create policy bank_accounts_delete on public.bank_accounts for delete to authenticated
  using (private.has_owner_access(owner_id, array['OWNER']));

-- ── invoices / payments ───────────────────────────────────────────────────
create policy invoices_select on public.invoices for select to authenticated
  using (
    private.can_access_room(owner_id, room_id)
    or (contract_id in (select private.my_contract_ids()) and status <> 'draft')
  );
-- writes: create_invoice_with_items(), issue_invoice(), void_invoice(), apply_payment() only

create policy invoice_items_select on public.invoice_items for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_id));

create policy payments_select on public.payments for select to authenticated
  using (
    private.has_owner_access(owner_id, array['OWNER', 'MANAGER'])
    or exists (
      select 1 from public.invoices i
      where i.id = invoice_id and i.contract_id in (select private.my_contract_ids())
    )
    or (select private.is_super_admin())
  );
-- NO insert/update/delete policy: the client can never confirm a payment.

create policy webhook_events_select on public.payment_webhook_events for select to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']) or (select private.is_super_admin()));

-- ── maintenance ───────────────────────────────────────────────────────────
create policy maintenance_select on public.maintenance_requests for select to authenticated
  using (
    private.can_access_room(owner_id, room_id)
    or tenant_id in (select private.my_tenant_ids())
    or reported_by = (select auth.uid())
  );
-- insert: create_maintenance_request() (derives owner from room)
create policy maintenance_update on public.maintenance_requests for update to authenticated
  using (private.can_access_room(owner_id, room_id))
  with check (private.can_access_room(owner_id, room_id));

-- ── notifications ─────────────────────────────────────────────────────────
create policy notifications_select on public.notifications for select to authenticated
  using (recipient_user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications for update to authenticated
  using (recipient_user_id = (select auth.uid()))
  with check (recipient_user_id = (select auth.uid()));

-- ── audit logs (read-only) ────────────────────────────────────────────────
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (private.has_owner_access(owner_id, array['OWNER']) or (select private.is_super_admin()));

-- ── AI conversations: the user's own, while they still work for that owner ─
create policy ai_conversations_select on public.ai_conversations for select to authenticated
  using (user_id = (select auth.uid()) and private.has_owner_access(owner_id));
create policy ai_conversations_insert on public.ai_conversations for insert to authenticated
  with check (user_id = (select auth.uid()) and private.has_owner_access(owner_id));
create policy ai_conversations_update on public.ai_conversations for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy ai_conversations_delete on public.ai_conversations for delete to authenticated
  using (user_id = (select auth.uid()));

create policy ai_messages_select on public.ai_messages for select to authenticated
  using (exists (select 1 from public.ai_conversations c where c.id = conversation_id));
create policy ai_messages_insert on public.ai_messages for insert to authenticated
  with check (
    role = 'user'
    and exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.owner_id = ai_messages.owner_id)
  );
