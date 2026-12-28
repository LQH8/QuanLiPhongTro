-- Homi — 20261218000100: billing integrity fixes found in docs/DEEP_AUDIT.md (B-H1, B-M3, B-M4, B-L1)
--
-- 1. create_invoice_with_items: a TERMINATED contract can still be billed for months it covered
--    (end_date >= period). Termination sets end_date = the move-out day, so the final prorated month and the
--    last meter readings are no longer lost. Every other rule is unchanged.
-- 2. reverse_payment: when the reversed payment came from a bank transfer, the transfer goes back to the
--    manual-matching queue (match_status = 'manual'), so "reverse, then match again" really works.
-- 3. match_webhook_event / dismiss_webhook_event: a transfer is matchable while part of it is NOT yet applied
--    (bank amount − confirmed payments of that transfer > 0). The excess of an overpaid transfer can be matched to
--    another invoice of the same owner, or dismissed (e.g. refunded in cash). Only the unapplied part moves.
-- 4. issue_invoice: an invoice with total 0 (discount ≥ subtotal) is settled on issue ('paid'); mark_overdue
--    never flags a zero invoice.
-- paid_amount still changes only inside private.apply_payment_core() / reverse_payment().

-- ── 1. invoices for terminated contracts ───────────────────────────────────────────────────────────────
create or replace function public.create_invoice_with_items(
  p_contract_id uuid, p_period date, p_items jsonb, p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_existing uuid;
  v_invoice uuid;
  v_sub bigint := 0;
  v_disc bigint := 0;
  v_item jsonb;
  v_amount bigint;
  v_type text;
  v_sort integer := 0;
begin
  select * into v_c from public.rental_contracts where id = p_contract_id;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if p_period is null or extract(day from p_period) <> 1
     or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  -- active, or terminated but the period is inside the (shortened) term: the final month is billable
  if not (
    v_c.status = 'active'
    or (v_c.status = 'terminated' and v_c.end_date >= p_period and v_c.start_date < (p_period + interval '1 month')::date)
  ) then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;

  select id into v_existing from public.invoices
   where contract_id = p_contract_id and period = p_period and status <> 'void';
  if v_existing is not null then
    return jsonb_build_object('invoice_id', v_existing, 'created', false);
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_type := v_item ->> 'item_type';
    v_amount := (v_item ->> 'amount')::bigint; -- non-integer amounts fail the cast
    if v_type = 'discount' then v_disc := v_disc + abs(v_amount); else v_sub := v_sub + v_amount; end if;
  end loop;

  begin
    insert into public.invoices (
      owner_id, contract_id, room_id, tenant_id, invoice_no, period, status,
      subtotal_amount, discount_amount, total_amount, paid_amount, payment_code, notes
    ) values (
      v_c.owner_id, v_c.id, v_c.room_id, v_c.primary_tenant_id, private.next_invoice_no(v_c.owner_id, p_period),
      p_period, 'draft', v_sub, v_disc, greatest(v_sub - v_disc, 0), 0, private.new_payment_code(), p_notes
    ) returning id into v_invoice;
  exception when unique_violation then
    select id into v_existing from public.invoices
     where contract_id = p_contract_id and period = p_period and status <> 'void';
    if v_existing is null then raise; end if;
    return jsonb_build_object('invoice_id', v_existing, 'created', false);
  end;

  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.invoice_items (
      owner_id, invoice_id, item_type, description, quantity, unit_price_amount, amount,
      service_id, utility_reading_id, sort_order
    ) values (
      v_c.owner_id, v_invoice, v_item ->> 'item_type', v_item ->> 'description',
      coalesce((v_item ->> 'quantity')::numeric, 1), (v_item ->> 'unit_price_amount')::bigint,
      (v_item ->> 'amount')::bigint, nullif(v_item ->> 'service_id', '')::uuid,
      nullif(v_item ->> 'utility_reading_id', '')::uuid, v_sort
    );
    v_sort := v_sort + 1;
  end loop;

  return jsonb_build_object('invoice_id', v_invoice, 'created', true);
end;
$$;

-- ── 2. reversing a bank payment puts the transfer back in the matching queue ──────────────────────────────
create or replace function public.reverse_payment(p_payment_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments;
  v_inv public.invoices;
  v_new_paid bigint;
begin
  select * into v_pay from public.payments where id = p_payment_id;
  if not found or not private.has_owner_access(v_pay.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  select * into v_inv from public.invoices where id = v_pay.invoice_id for update;
  -- re-read under the invoice lock
  select * into v_pay from public.payments where id = p_payment_id for update;
  if v_pay.status <> 'confirmed' then
    return p_payment_id;
  end if;

  update public.payments
     set status = 'reversed', reversed_at = now(), reverse_reason = trim(p_reason)
   where id = p_payment_id;

  v_new_paid := greatest(v_inv.paid_amount - v_pay.amount, 0);
  update public.invoices
     set paid_amount = v_new_paid,
         status = case
           when v_new_paid >= total_amount then 'paid'
           when due_date < private.today_vn() then 'overdue'
           when v_new_paid > 0 then 'partially_paid'
           else 'issued'
         end
   where id = v_inv.id;

  if v_pay.webhook_event_id is not null then
    update public.payment_webhook_events
       set match_status = 'manual', matched_invoice_id = null, error = 'PAYMENT_REVERSED', processed_at = now()
     where id = v_pay.webhook_event_id;
  end if;
  return p_payment_id;
end;
$$;

-- ── 3. match / dismiss work on the UNAPPLIED part of a transfer ─────────────────────────────────────────
create or replace function private.webhook_event_unapplied(p_event_id uuid, p_amount bigint)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(p_amount - coalesce(sum(p.amount), 0), 0)::bigint
    from public.payments p
   where p.webhook_event_id = p_event_id and p.status = 'confirmed';
$$;
revoke all on function private.webhook_event_unapplied(uuid, bigint) from public, anon, authenticated, service_role;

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
  v_unapplied bigint;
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
  v_unapplied := private.webhook_event_unapplied(v_ev.id, v_ev.amount);
  if v_unapplied <= 0 then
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
  -- the excess of this transfer was already applied to this very invoice
  if exists (
    select 1 from public.payments p
     where p.webhook_event_id = v_ev.id and p.invoice_id = v_inv.id and p.status = 'confirmed'
  ) then
    raise exception 'INVOICE_NOT_PAYABLE' using errcode = 'P0001';
  end if;

  v_pay := private.apply_payment_core(
    v_inv.id, v_unapplied, 'bank_transfer', v_ev.transaction_at, v_ev.id, null,
    'Ghép tay giao dịch ngân hàng' || coalesce(': ' || v_note, ''),
    coalesce(v_ev.reference_code, 'SEPAY-' || v_ev.provider_event_id)
  );
  if v_pay.id is null then
    raise exception 'INVOICE_NOT_PAYABLE' using errcode = 'P0001';
  end if;

  select e.match_status into v_status from public.payment_webhook_events e where e.id = v_ev.id;
  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (
    v_ev.owner_id, v_uid, 'payment_webhook_events.manual_match', 'payment_webhook_events', v_ev.id::text,
    jsonb_build_object('match_status', v_ev.match_status, 'matched_invoice_id', v_ev.matched_invoice_id, 'error', v_ev.error,
                       'unapplied_amount', v_unapplied),
    jsonb_build_object('match_status', v_status, 'matched_invoice_id', v_inv.id, 'payment_id', v_pay.id,
                       'applied_amount', v_pay.amount, 'bank_amount', v_ev.amount, 'note', v_note)
  );
  return v_pay;
end;
$$;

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
  v_unapplied bigint;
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
  v_unapplied := private.webhook_event_unapplied(v_ev.id, v_ev.amount);
  if v_unapplied <= 0 then
    raise exception 'EVENT_ALREADY_MATCHED' using errcode = 'P0001';
  end if;

  -- no money moves: payments already applied from this transfer stay; only the unapplied part is closed
  update public.payment_webhook_events
     set match_status = 'ignored', error = 'DISMISSED', processed_at = now()
   where id = v_ev.id;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, before, after)
  values (
    v_ev.owner_id, v_uid, 'payment_webhook_events.dismiss', 'payment_webhook_events', v_ev.id::text,
    jsonb_build_object('match_status', v_ev.match_status, 'error', v_ev.error),
    jsonb_build_object('match_status', 'ignored', 'reason', v_reason, 'unapplied_amount', v_unapplied)
  );
  return v_ev.id;
end;
$$;

revoke all on function public.match_webhook_event(uuid, uuid, text) from public, anon;
revoke all on function public.dismiss_webhook_event(uuid, text) from public, anon;

-- ── 4. zero invoices are settled on issue and never overdue ────────────────────────────────────────────
create or replace function public.issue_invoice(p_invoice_id uuid, p_due_date date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_today date := private.today_vn();
  v_user uuid;
begin
  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if not found or not private.has_owner_access(v_inv.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_inv.status <> 'draft' then
    raise exception 'INVOICE_NOT_DRAFT' using errcode = 'P0001';
  end if;
  if p_due_date is null or p_due_date < v_today then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  update public.invoices
     set status = case when total_amount = 0 then 'paid' else 'issued' end,
         issue_date = v_today, due_date = p_due_date, issued_at = now()
   where id = p_invoice_id;

  select t.user_id into v_user from public.tenants t where t.id = v_inv.tenant_id;
  perform private.notify(v_inv.owner_id, v_user, 'invoice_issued', 'Có hóa đơn mới',
    'Hóa đơn ' || v_inv.invoice_no || ' đã được phát hành. Hạn thanh toán ' || to_char(p_due_date, 'DD/MM/YYYY') || '.',
    jsonb_build_object('invoiceId', p_invoice_id));
  return p_invoice_id;
end;
$$;

create or replace function public.mark_overdue_invoices()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not (private.is_service_role() or private.is_super_admin()) then
    perform private.forbid();
  end if;
  update public.invoices
     set status = 'overdue'
   where status in ('issued', 'partially_paid') and due_date < private.today_vn()
     and total_amount > paid_amount;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
