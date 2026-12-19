-- SmartHost AI — 20261216000100: manual matching of SePay bank transfers
-- docs/DATABASE_DESIGN.md §Ghép giao dịch thủ công · skill payment-integration
--
-- WHY: a transfer whose content has no / a wrong payment code (or that arrived for a void invoice) is stored by the
-- webhook as `unmatched` / `manual` and never reaches an invoice. The owner (or a MANAGER) must be able to attach it
-- to the right invoice — without ever writing paid_amount from the client.
--
-- DESIGN
--   1. apply_payment() is split, behaviour unchanged:
--        public.apply_payment      = input checks + AUTHORIZATION (who may call, with or without a webhook event)
--        private.apply_payment_core = the money logic (invoice lock FOR UPDATE, idempotency, overpay cap, status,
--                                     webhook match_status, tenant notification) — moved verbatim.
--      The core is not executable by any API role (anon / authenticated / service_role); only SECURITY DEFINER
--      functions owned by the migration role reach it. One implementation of the money rules, two entry points.
--   2. public.match_webhook_event(event, invoice, note) — OWNER/MANAGER of the event's owner. Locks the event row,
--      refuses events already applied (a confirmed payment references it), outgoing / zero transfers, events of
--      another owner (FORBIDDEN, same as "not found") and invoices of another owner or not payable. Applies the
--      FULL bank amount through the core (capped at the outstanding amount; the excess is flagged `overpaid`),
--      then writes an explicit audit row (who, before/after, note). paid_amount still changes only in the core.
--   3. public.dismiss_webhook_event(event, reason) — mark a non-rent transfer as `ignored` (no money moves).
--      The event row keeps amount/content/payload untouched (immutable log); only match_status/error/processed_at.
--
-- "Matchable" = transfer_type 'in', amount > 0, owner known, and no CONFIRMED payment references the event.
-- A wrongly matched event can therefore be corrected: reverse_payment() the payment, then match it again.

-- ── 1. money logic (moved unchanged from public.apply_payment, 20261207000800) ─────────────────────────────
create or replace function private.apply_payment_core(
  p_invoice_id uuid,
  p_amount bigint,
  p_method text,
  p_paid_at timestamptz,
  p_webhook_event_id uuid,
  p_idempotency_key text,
  p_notes text,
  p_reference text
)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_payment public.payments;
  v_remaining bigint;
  v_apply bigint;
  v_new_paid bigint;
  v_user uuid;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;

  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'INVOICE_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- idempotency: same client request key
  if p_idempotency_key is not null then
    select * into v_payment from public.payments
     where owner_id = v_inv.owner_id and idempotency_key = p_idempotency_key;
    if found then return v_payment; end if;
  end if;
  -- idempotency: same bank event already applied to this invoice
  if p_webhook_event_id is not null then
    select * into v_payment from public.payments
     where webhook_event_id = p_webhook_event_id and invoice_id = v_inv.id and status = 'confirmed';
    if found then return v_payment; end if;
  end if;

  v_remaining := v_inv.total_amount - v_inv.paid_amount;

  if v_inv.status in ('void', 'draft') or v_remaining <= 0 then
    if p_webhook_event_id is not null then
      -- do NOT raise: keep the flag on the event for manual handling
      update public.payment_webhook_events
         set match_status = case when v_inv.status in ('void', 'draft') then 'manual' else 'overpaid' end,
             matched_invoice_id = v_inv.id,
             processed_at = now()
       where id = p_webhook_event_id;
      return null;
    end if;
    raise exception 'INVOICE_NOT_PAYABLE' using errcode = 'P0001';
  end if;

  v_apply := least(p_amount, v_remaining);
  v_new_paid := v_inv.paid_amount + v_apply;

  insert into public.payments (
    owner_id, invoice_id, amount, method, status, paid_at, webhook_event_id,
    reference, idempotency_key, recorded_by, notes
  ) values (
    v_inv.owner_id, v_inv.id, v_apply, p_method, 'confirmed', coalesce(p_paid_at, now()), p_webhook_event_id,
    p_reference, p_idempotency_key, (select auth.uid()), p_notes
  ) returning * into v_payment;

  update public.invoices
     set paid_amount = v_new_paid,
         status = case
           when v_new_paid >= total_amount then 'paid'
           when status = 'overdue' then 'overdue'   -- partial payment on an overdue invoice stays overdue
           else 'partially_paid'
         end
   where id = v_inv.id;

  if p_webhook_event_id is not null then
    update public.payment_webhook_events
       set match_status = case
             when p_amount > v_remaining then 'overpaid'
             when p_amount < v_remaining then 'partial'
             else 'matched' end,
           matched_invoice_id = v_inv.id,
           processed_at = now()
     where id = p_webhook_event_id;
  end if;

  select t.user_id into v_user from public.tenants t where t.id = v_inv.tenant_id;
  perform private.notify(v_inv.owner_id, v_user, 'payment_received', 'Đã nhận thanh toán',
    'Đã ghi nhận ' || to_char(v_apply, 'FM999G999G999G999') || ' đ cho hóa đơn ' || v_inv.invoice_no || '.',
    jsonb_build_object('invoiceId', v_inv.id, 'paymentId', v_payment.id));

  return v_payment;
end;
$$;

revoke all on function private.apply_payment_core(uuid, bigint, text, timestamptz, uuid, text, text, text)
  from public, anon, authenticated, service_role;

-- ── 2. public entry point: same signature, same rules, authorization only ───────────────────────────────
-- Callers:
--   * OWNER/MANAGER (cash / manual transfer)  → p_webhook_event_id must be null
--   * the backend (service_role) for SePay webhook events
create or replace function public.apply_payment(
  p_invoice_id uuid,
  p_amount bigint,
  p_method text,
  p_paid_at timestamptz default now(),
  p_webhook_event_id uuid default null,
  p_idempotency_key text default null,
  p_notes text default null,
  p_reference text default null
)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_is_backend boolean := private.is_service_role() and (select auth.uid()) is null;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  if p_method not in ('bank_transfer', 'cash', 'other') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  -- owner_id of an invoice never changes; the core takes the row lock
  select i.owner_id into v_owner from public.invoices i where i.id = p_invoice_id;
  if not found then
    if v_is_backend then raise exception 'INVOICE_NOT_FOUND' using errcode = 'P0001'; end if;
    perform private.forbid();
  end if;

  if v_is_backend then
    null; -- trusted backend path (webhook / jobs)
  elsif p_webhook_event_id is not null
     or not private.has_owner_access(v_owner, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;

  return private.apply_payment_core(
    p_invoice_id, p_amount, p_method, p_paid_at, p_webhook_event_id, p_idempotency_key, p_notes, p_reference
  );
end;
$$;

-- ── 3. manual match ────────────────────────────────────────────────────────────────────────────────────
create or replace function public.match_webhook_event(p_event_id uuid, p_invoice_id uuid, p_note text default null)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ev public.payment_webhook_events;
  v_inv public.invoices;
  v_pay public.payments;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
  v_status text;
begin
  if v_uid is null then
    perform private.forbid();
  end if;

  -- lock the event: two people matching the same transfer serialize here
  select * into v_ev from public.payment_webhook_events where id = p_event_id for update;
  if not found or v_ev.owner_id is null
     or not private.has_owner_access(v_ev.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_ev.transfer_type <> 'in' or v_ev.amount <= 0 then
    raise exception 'EVENT_NOT_MATCHABLE' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.payments p where p.webhook_event_id = v_ev.id and p.status = 'confirmed'
  ) then
    raise exception 'EVENT_ALREADY_MATCHED' using errcode = 'P0001';
  end if;

  select * into v_inv from public.invoices where id = p_invoice_id;
  -- another owner's invoice looks exactly like a missing one
  if not found or v_inv.owner_id <> v_ev.owner_id then
    perform private.forbid();
  end if;
  if v_inv.status not in ('issued', 'partially_paid', 'overdue') or v_inv.total_amount - v_inv.paid_amount <= 0 then
    raise exception 'INVOICE_NOT_PAYABLE' using errcode = 'P0001';
  end if;

  v_pay := private.apply_payment_core(
    v_inv.id, v_ev.amount, 'bank_transfer', v_ev.transaction_at, v_ev.id, null,
    'Ghép tay giao dịch ngân hàng' || coalesce(': ' || v_note, ''),
    coalesce(v_ev.reference_code, 'SEPAY-' || v_ev.provider_event_id)
  );
  if v_pay.id is null then
    -- the invoice became unpayable between the check and the lock (concurrent payment)
    raise exception 'INVOICE_NOT_PAYABLE' using errcode = 'P0001';
  end if;

  select e.match_status into v_status from public.payment_webhook_events e where e.id = v_ev.id;
  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (
    v_ev.owner_id, v_uid, 'payment_webhook_events.manual_match', 'payment_webhook_events', v_ev.id::text,
    jsonb_build_object('match_status', v_ev.match_status, 'matched_invoice_id', v_ev.matched_invoice_id, 'error', v_ev.error),
    jsonb_build_object('match_status', v_status, 'matched_invoice_id', v_inv.id, 'payment_id', v_pay.id,
                       'applied_amount', v_pay.amount, 'bank_amount', v_ev.amount, 'note', v_note)
  );
  return v_pay;
end;
$$;

-- ── 4. dismiss (not a rent payment: personal transfer, refund, test) ───────────────────────────────────
create or replace function public.dismiss_webhook_event(p_event_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ev public.payment_webhook_events;
  v_reason text := left(trim(coalesce(p_reason, '')), 300);
begin
  if v_uid is null then
    perform private.forbid();
  end if;
  select * into v_ev from public.payment_webhook_events where id = p_event_id for update;
  if not found or v_ev.owner_id is null
     or not private.has_owner_access(v_ev.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.payments p where p.webhook_event_id = v_ev.id and p.status = 'confirmed'
  ) then
    raise exception 'EVENT_ALREADY_MATCHED' using errcode = 'P0001';
  end if;

  update public.payment_webhook_events
     set match_status = 'ignored', error = 'DISMISSED', processed_at = now()
   where id = v_ev.id;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (
    v_ev.owner_id, v_uid, 'payment_webhook_events.dismiss', 'payment_webhook_events', v_ev.id::text,
    jsonb_build_object('match_status', v_ev.match_status, 'error', v_ev.error),
    jsonb_build_object('match_status', 'ignored', 'reason', v_reason)
  );
  return v_ev.id;
end;
$$;

-- Postgres grants EXECUTE to PUBLIC on new functions: only signed-in users (re-checked inside) may call these.
revoke all on function public.match_webhook_event(uuid, uuid, text) from public, anon;
revoke all on function public.dismiss_webhook_event(uuid, text) from public, anon;
grant execute on function public.match_webhook_event(uuid, uuid, text) to authenticated;
grant execute on function public.dismiss_webhook_event(uuid, text) to authenticated;

-- the manual-matching queue: an owner's incoming transfers the webhook left unapplied, newest first
create index if not exists payment_webhook_events_queue_idx
  on public.payment_webhook_events (owner_id, received_at desc)
  where transfer_type = 'in' and match_status in ('unmatched', 'manual', 'overpaid');
