/**
 * Hóa đơn bổ sung — migration 20270104000100. Money that came up after the month's invoice was sent:
 *  - moveOutExtraUsage            read-only: electricity / water used between the reading on the issued invoice and the
 *                                 move-out value (meter_handovers). Empty when nothing is left to charge.
 *  - createSupplementaryInvoice   a draft with those lines and / or hand-typed ones. The issued invoice is not touched.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult, InvoiceItem, Invoice, RentalContract, UtilityRate, UtilityReading } from "@smarthost/types";
import { supplementaryInvoiceSchema, type SupplementaryInvoiceInput } from "@smarthost/schemas";
import { addDays, addMonthsToPeriod, calcUtilityCost, UTILITY_LABEL, type DraftInvoiceItem } from "@smarthost/shared";
import { fail, fromPostgrestError, ok } from "../errors";
import { loadHandovers } from "../supabase/handovers";
import { DataSourceError, manyAll } from "../supabase/query";
import { pickRate } from "./index";

type Client = SupabaseClient;

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function moveOutExtraUsage(
  c: Client,
  ownerId: string,
  input: { contractId: string; period: string },
): Promise<ActionResult<DraftInvoiceItem[]>> {
  const { contractId, period } = input;
  const ct = await c.from("rental_contracts").select("*").eq("owner_id", ownerId).eq("id", contractId).maybeSingle();
  if (ct.error) return fromPostgrestError(ct.error);
  if (!ct.data) return fail("NOT_FOUND", "Không tìm thấy hợp đồng hoặc bạn không có quyền.");
  const contract = ct.data as RentalContract;
  try {
    const inMonth = (await loadHandovers(c, ownerId, period, addDays(addMonthsToPeriod(period, 1), -1))).filter((h) => h.room_id === contract.room_id);
    const own = inMonth.filter((h) => h.contract_id === contractId && h.kind !== "move_in");
    if (own.length === 0) return ok([]);

    const invoices = (
      await manyAll<Invoice>(() => c.from("invoices").select("*").eq("owner_id", ownerId).eq("contract_id", contractId).eq("period", period).order("id"), "hóa đơn")
    ).filter((i) => i.status !== "void");
    const monthly = invoices.find((i) => i.kind !== "supplementary");
    // not invoiced yet, or still a draft: the monthly invoice itself is where the move-out value belongs
    if (!monthly || monthly.status === "draft") return ok([]);

    const [items, readings, rates, room] = await Promise.all([
      manyAll<InvoiceItem>(() => c.from("invoice_items").select("*").eq("owner_id", ownerId).in("invoice_id", invoices.map((i) => i.id)).order("id"), "khoản thu"),
      manyAll<UtilityReading>(
        () =>
          c.from("utility_readings").select("*").eq("owner_id", ownerId).eq("room_id", contract.room_id)
            .in("period", [period, addMonthsToPeriod(period, -1)]).order("id"),
        "chỉ số",
      ),
      manyAll<UtilityRate>(() => c.from("utility_rates").select("*").eq("owner_id", ownerId).order("id"), "đơn giá"),
      c.from("rooms").select("id, property_id").eq("owner_id", ownerId).eq("id", contract.room_id).maybeSingle(),
    ]);
    if (room.error) return fromPostgrestError(room.error);
    const propertyId = (room.data as { property_id?: string } | null)?.property_id ?? "";

    const lines: DraftInvoiceItem[] = [];
    for (const h of own) {
      const type = h.utility_type;
      const billed = items.filter((i) => i.item_type === type);
      if (billed.some((i) => i.invoice_id !== monthly.id)) continue; // already on a supplementary invoice
      const line = billed[0];
      const reading = readings.find((r) => r.utility_type === type && r.period === period);
      let from: number;
      let usedBefore = 0;
      if (line) {
        // a line without a reading ended on the move-out value itself: nothing left
        if (!line.utility_reading_id || reading?.id !== line.utility_reading_id) continue;
        from = Number(reading.current_value);
        usedBefore = Number(line.quantity);
      } else {
        // the month was invoiced without this meter: everything since the renter's starting value
        const inbound = inMonth.find((x) => x.utility_type === type && x.contract_id === contractId && x.kind === "move_in") ?? inMonth
          .filter((x) => x.utility_type === type && x.kind !== "move_in" && x.contract_id !== contractId && x.read_on <= contract.start_date)
          .sort((a, b) => b.read_on.localeCompare(a.read_on))[0];
        const prev = readings.find((r) => r.utility_type === type && r.period !== period);
        const start = inbound?.reading_value ?? reading?.previous_value ?? prev?.current_value;
        if (start === undefined) continue;
        from = Number(start);
      }
      const to = Number(h.reading_value);
      const used = round2(to - from);
      if (used <= 0) continue;
      const label = UTILITY_LABEL[type].label.toLowerCase();
      const rate = pickRate(rates, propertyId, type, period);
      if (!rate) return fail("CONFLICT", `Chưa có bảng giá ${label} áp dụng cho kỳ này.`);
      const price = {
        pricing_model: rate.pricing_model,
        unit_price_amount: rate.unit_price_amount === null ? null : Number(rate.unit_price_amount),
        tiers: rate.tiers,
      };
      // tiered prices: the extra units continue on the month's tiers, they do not start again from the cheapest one
      const amount = calcUtilityCost(round2(usedBefore + used), price) - calcUtilityCost(usedBefore, price);
      if (amount <= 0) continue;
      const tiered = rate.pricing_model === "tiered";
      lines.push({
        item_type: type,
        description: `Tiền ${label}${line ? " dùng thêm" : ""} (${from} → ${to}${tiered ? ", giá bậc thang" : ""}, chốt khi trả phòng)`,
        quantity: used,
        unit_price_amount: tiered ? Math.round(amount / used) : Number(rate.unit_price_amount ?? 0),
        amount,
      });
    }
    return ok(lines);
  } catch (e) {
    if (e instanceof DataSourceError) return fromPostgrestError((e.cause ?? { code: e.code }) as { code?: string; message?: string });
    throw e;
  }
}

export async function createSupplementaryInvoice(c: Client, ownerId: string, input: SupplementaryInvoiceInput): Promise<ActionResult<{ id: string }>> {
  const p = supplementaryInvoiceSchema.safeParse(input);
  if (!p.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of p.error.issues) (fieldErrors[issue.path.map(String).join(".") || "_form"] ??= []).push(issue.message);
    return fail("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", fieldErrors);
  }
  const { contractId, period, extras, includeMeters } = p.data;
  let meters: DraftInvoiceItem[] = [];
  if (includeMeters) {
    const m = await moveOutExtraUsage(c, ownerId, { contractId, period });
    if (!m.ok) return m;
    meters = m.data;
  }
  if (meters.length + extras.length === 0) return fail("CONFLICT", "Không còn điện nước dùng thêm để thu.");
  const { data, error } = await c.rpc("create_supplementary_invoice", {
    p_contract_id: contractId,
    p_period: period,
    p_items: [
      ...meters,
      ...extras.map((x) => ({ item_type: "other", description: x.description, quantity: 1, unit_price_amount: x.amount, amount: x.amount })),
    ],
  });
  if (error) return fromPostgrestError(error);
  return ok({ id: String(data) });
}
