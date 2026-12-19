/**
 * SePay webhook processing (see .claude/skills/payment-integration).
 *
 * Flow: (route verifies API key, constant-time) → parse + validate body → resolve owner by receiving account →
 * insert payment_webhook_events ON CONFLICT (provider, provider_event_id) DO NOTHING → only transferType "in" →
 * extract payment code → apply_payment() (idempotent per event+invoice, caps overpayment) → 2xx quickly.
 *
 * Response policy: SePay retries non-2xx. We return 200 for everything that is recorded (including
 * duplicates, ignored and "needs manual matching") and 500 only for transient failures where a retry helps.
 * Payload field names / auth header / expected response: xác minh với tài liệu SePay hiện hành.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WebhookMatchStatus } from "@smarthost/types";
import { sepayWebhookSchema } from "@smarthost/schemas";
import { bankMatchesGateway, extractPaymentCode, isPaymentCode } from "@smarthost/shared";

export interface SepayProcessResult {
  /** HTTP status to return to SePay */
  httpStatus: 200 | 400 | 401 | 500;
  body: { success: boolean; message?: string };
  matchStatus?: WebhookMatchStatus;
  duplicate?: boolean;
}

/** Constant-time check of `Authorization: Apikey <key>` (xác minh định dạng header với tài liệu SePay). */
export function verifySepayAuthorization(header: string | null, expectedKey: string): boolean {
  if (!header || !expectedKey) return false;
  const match = /^Apikey\s+(.+)$/i.exec(header.trim());
  const provided = match?.[1] ?? "";
  const a = new TextEncoder().encode(provided);
  const b = new TextEncoder().encode(expectedKey);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/** SePay sends "YYYY-MM-DD HH:mm:ss" in Vietnam time without an offset. */
export function parseSepayDate(value: string): string {
  const v = value.trim();
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(v)) return new Date(v).toISOString();
  const iso = `${v.replace(" ", "T")}+07:00`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error("INVALID_DATE");
  return d.toISOString();
}

const ok = (matchStatus?: WebhookMatchStatus, extra: Partial<SepayProcessResult> = {}): SepayProcessResult => ({
  httpStatus: 200,
  body: { success: true },
  ...(matchStatus ? { matchStatus } : {}),
  ...extra,
});

type EventRow = { id: string; owner_id: string | null; match_status: WebhookMatchStatus; processed_at: string | null };

/**
 * `admin` must be a service-role client (server only). It bypasses RLS, so every query here filters
 * explicitly and the owner is derived from data, never from the request.
 */
export async function processSepayWebhook(admin: SupabaseClient, rawBody: string): Promise<SepayProcessResult> {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return { httpStatus: 400, body: { success: false, message: "Invalid JSON" } };
  }
  const parsed = sepayWebhookSchema.safeParse(json);
  if (!parsed.success) {
    return { httpStatus: 400, body: { success: false, message: "Invalid payload" } };
  }
  const body = parsed.data;

  let transactionAt: string;
  try {
    transactionAt = parseSepayDate(body.transactionDate);
  } catch {
    return { httpStatus: 400, body: { success: false, message: "Invalid transactionDate" } };
  }

  // owner = the landlord who registered this receiving account (exactly one match, else manual).
  // Several rows (same number under different banks, registered before 20261218000200): narrow by the gateway.
  const accounts = await admin
    .from("bank_accounts")
    .select("owner_id, bank_code, bank_name")
    .eq("account_number", body.accountNumber)
    .limit(10);
  if (accounts.error) return { httpStatus: 500, body: { success: false, message: "Temporary error" } };
  const rows = (accounts.data ?? []) as Array<{ owner_id: string; bank_code: string; bank_name: string }>;
  const candidates = rows.length > 1 ? rows.filter((r) => bankMatchesGateway(body.gateway, r)) : rows;
  const owners = new Set(candidates.map((r) => r.owner_id));
  const ownerId = owners.size === 1 ? ([...owners][0] ?? null) : null;

  const providerEventId = String(body.id);
  const inserted = await admin
    .from("payment_webhook_events")
    .upsert(
      {
        owner_id: ownerId,
        provider: "sepay",
        provider_event_id: providerEventId,
        account_number: body.accountNumber,
        amount: body.transferAmount,
        content: body.content ?? "",
        reference_code: body.referenceCode ?? null,
        transfer_type: body.transferType,
        transaction_at: transactionAt,
        payload: json,
        match_status: "unmatched",
      },
      { onConflict: "provider,provider_event_id", ignoreDuplicates: true },
    )
    .select("id, owner_id, match_status, processed_at")
    .maybeSingle();
  if (inserted.error) return { httpStatus: 500, body: { success: false, message: "Temporary error" } };

  let event = inserted.data as EventRow | null;
  let duplicate = false;
  if (!event) {
    // duplicate delivery: finish processing only if the first attempt never completed
    duplicate = true;
    const existing = await admin
      .from("payment_webhook_events")
      .select("id, owner_id, match_status, processed_at")
      .eq("provider", "sepay")
      .eq("provider_event_id", providerEventId)
      .maybeSingle();
    if (existing.error) return { httpStatus: 500, body: { success: false, message: "Temporary error" } };
    event = existing.data as EventRow | null;
    if (!event || event.processed_at) return ok(event?.match_status, { duplicate: true });
  }

  const mark = async (status: WebhookMatchStatus, error: string | null = null) => {
    await admin
      .from("payment_webhook_events")
      .update({ match_status: status, error, processed_at: new Date().toISOString() })
      .eq("id", event.id);
    return ok(status, duplicate ? { duplicate } : {});
  };

  if (body.transferType !== "in" || body.transferAmount <= 0) return mark("ignored");
  if (!event.owner_id) return mark("manual", owners.size > 1 ? "AMBIGUOUS_ACCOUNT" : "UNKNOWN_ACCOUNT");

  const fromField = body.code && isPaymentCode(body.code) ? body.code.trim().toUpperCase() : null;
  const code = fromField ?? extractPaymentCode(`${body.content ?? ""} ${body.description ?? ""}`);
  if (!code) return mark("unmatched", "NO_PAYMENT_CODE");

  const invoiceRes = await admin
    .from("invoices")
    .select("id, owner_id")
    .eq("payment_code", code)
    .eq("owner_id", event.owner_id)
    .maybeSingle();
  if (invoiceRes.error) return { httpStatus: 500, body: { success: false, message: "Temporary error" } };
  const invoice = invoiceRes.data as { id: string; owner_id: string } | null;
  if (!invoice) return mark("manual", "INVOICE_NOT_FOUND");

  const applied = await admin.rpc("apply_payment", {
    p_invoice_id: invoice.id,
    p_amount: body.transferAmount,
    p_method: "bank_transfer",
    p_paid_at: transactionAt,
    p_webhook_event_id: event.id,
    p_reference: body.referenceCode ?? null,
  });
  if (applied.error) {
    const msg = applied.error.message ?? "";
    if (/INVOICE_NOT_FOUND|INVOICE_NOT_PAYABLE|INVALID_AMOUNT/.test(msg)) return mark("manual", msg.slice(0, 200));
    await admin.from("payment_webhook_events").update({ error: msg.slice(0, 200) }).eq("id", event.id);
    return { httpStatus: 500, body: { success: false, message: "Temporary error" } };
  }

  // apply_payment set match_status (matched / partial / overpaid / manual) on the event
  const after = await admin.from("payment_webhook_events").select("match_status").eq("id", event.id).maybeSingle();
  const status = ((after.data as { match_status?: WebhookMatchStatus } | null)?.match_status ?? "matched") as WebhookMatchStatus;
  return ok(status, duplicate ? { duplicate } : {});
}
