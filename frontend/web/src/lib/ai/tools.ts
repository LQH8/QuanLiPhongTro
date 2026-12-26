import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import type { FunctionDeclaration } from "@google/genai";
import type { SmartHostDataSource } from "@smarthost/types";
import { INVOICE_STATUSES, ROOM_STATUSES } from "@smarthost/types";
import {
  CONTRACT_STATUS, MAINTENANCE_PRIORITY, MAINTENANCE_STATUS, ROOM_STATUS, calcConsumption, displayInvoiceStatus, periodOf, todayVN,
  currentRent,
} from "@smarthost/shared";

/**
 * Read-only tools the assistant may call. Each one:
 *  - validates its arguments with zod (the model's input is untrusted),
 *  - reads through the request's data source (RLS-scoped in Supabase mode), with ownerId/userId from the SESSION,
 *  - returns only the fields the answer needs (no phone numbers, ID numbers, bank account numbers).
 * No tool writes data: money and records are only changed by the user through the normal screens.
 */
export interface AiToolContext {
  ds: SmartHostDataSource;
  /** OWNER side: the owner whose data is in scope. */
  ownerId?: string;
  /** TENANT side: the renter's own user id. */
  userId?: string;
}

export interface AiTool<S extends z.ZodType = z.ZodType> {
  name: string;
  /** Short Vietnamese label shown in the UI while the tool runs. */
  label: string;
  description: string;
  input: S;
  run(ctx: AiToolContext, args: z.infer<S>): Promise<unknown>;
}

const LIST_LIMIT = 30;
const OPEN_INVOICE = new Set(["issued", "partially_paid", "overdue"]);
const OPEN_MAINTENANCE = new Set(["open", "assigned", "in_progress"]);

function tool<S extends z.ZodType>(t: AiTool<S>): AiTool<S> {
  return t;
}
function ownerOf(ctx: AiToolContext): string {
  if (!ctx.ownerId) throw new Error("NO_OWNER_CONTEXT");
  return ctx.ownerId;
}
function userOf(ctx: AiToolContext): string {
  if (!ctx.userId) throw new Error("NO_USER_CONTEXT");
  return ctx.userId;
}
/**
 * Invoice status as the screens show it: an unpaid invoice past its due date reads "Quá hạn" (+ days) even before the
 * nightly job stores `overdue` — the assistant must never say "Chờ thanh toán" for a late bill.
 */
function invoiceStatusText(i: Parameters<typeof displayInvoiceStatus>[0]): string {
  const shown = displayInvoiceStatus(i);
  return shown.overdueDays ? `${shown.label} (${shown.overdueDays} ngày)` : shown.label;
}

/** "2026-12" or "2026-12-01" → "2026-12-01". */
const periodArg = z.string().regex(/^\d{4}-\d{2}(-01)?$/, "Dạng YYYY-MM").transform((v) => `${v.slice(0, 7)}-01`);

// ───────────────────────────── Owner side ─────────────────────────────

export const OWNER_TOOLS = [
  tool({
    name: "get_overview",
    label: "Đang xem tổng quan",
    description:
      "Số liệu tổng quan của chủ nhà hôm nay: số phòng (trống/đang thuê/bảo trì), tỷ lệ lấp đầy, tiền đã thu tháng này, " +
      "tổng tiền còn nợ, số hóa đơn chưa thu/quá hạn, hợp đồng sắp hết hạn trong 30 ngày, yêu cầu sửa chữa đang mở.",
    input: z.object({}).strict(),
    async run(ctx) {
      const o = await ctx.ds.getOwnerOverview(ownerOf(ctx));
      return {
        today: todayVN(),
        currentPeriod: periodOf(),
        totalRooms: o.totalRooms,
        occupiedRooms: o.occupiedRooms,
        vacantRooms: o.vacantRooms,
        maintenanceRooms: o.maintenanceRooms,
        occupancyPercent: Math.round(o.occupancyRate * 100),
        collectedThisMonthVND: o.monthRevenue.value,
        outstandingVND: o.outstandingAmount,
        unpaidInvoices: o.unpaidInvoices,
        overdueInvoices: o.overdueInvoices,
        contractsEndingWithin30Days: o.expiringContracts,
        openMaintenanceRequests: o.openMaintenance,
      };
    },
  }),
  tool({
    name: "list_rooms",
    label: "Đang xem danh sách phòng",
    description: "Danh sách phòng (tối đa 30), lọc theo trạng thái hoặc tìm theo mã phòng/tên người thuê. Có giá thuê, người đang thuê, tiền còn nợ.",
    input: z.object({
      status: z.enum(ROOM_STATUSES).optional().describe("vacant=trống, occupied=đang thuê, reserved=đã cọc, maintenance=bảo trì"),
      search: z.string().max(60).optional(),
    }).strict(),
    async run(ctx, args) {
      const rooms = await ctx.ds.listRooms(ownerOf(ctx), { status: args.status, search: args.search });
      return {
        total: rooms.length,
        rooms: rooms.slice(0, LIST_LIMIT).map((r) => ({
          room: r.code,
          property: r.propertyName,
          building: r.buildingName,
          status: ROOM_STATUS[r.status].label,
          rentVND: r.base_rent_amount,
          tenant: r.currentTenantName,
          occupants: r.occupantCount,
          contractEnds: r.contractEndDate,
          outstandingVND: r.outstandingAmount,
        })),
      };
    },
  }),
  tool({
    name: "list_invoices",
    label: "Đang xem hóa đơn",
    description:
      "Danh sách hóa đơn (tối đa 30). state='unpaid' = còn phải thu (đã phát hành, trả một phần, quá hạn); 'overdue' = quá hạn; " +
      "hoặc một trạng thái cụ thể. Có thể lọc theo kỳ (YYYY-MM) và tìm theo mã phòng/tên người thuê.",
    input: z.object({
      state: z.enum(["unpaid", ...INVOICE_STATUSES]).optional(),
      period: periodArg.optional(),
      search: z.string().max(60).optional(),
    }).strict(),
    async run(ctx, args) {
      // filter on the DISPLAYED status (late "issued" bills count as overdue, like the invoices screen)
      let rows = await ctx.ds.listInvoices(ownerOf(ctx), { period: args.period, search: args.search });
      if (args.state === "unpaid") rows = rows.filter((i) => OPEN_INVOICE.has(i.status));
      else if (args.state) rows = rows.filter((i) => displayInvoiceStatus(i).status === args.state);
      return {
        total: rows.length,
        totalOutstandingVND: rows.reduce((s, i) => s + i.outstandingAmount, 0),
        invoices: rows.slice(0, LIST_LIMIT).map((i) => ({
          invoiceNo: i.invoice_no,
          room: i.roomCode,
          property: i.propertyName,
          tenant: i.tenantName,
          period: i.period.slice(0, 7),
          dueDate: i.due_date,
          totalVND: i.total_amount,
          paidVND: i.paid_amount,
          outstandingVND: i.outstandingAmount,
          status: invoiceStatusText(i),
        })),
      };
    },
  }),
  tool({
    name: "list_contracts",
    label: "Đang xem hợp đồng",
    description: "Hợp đồng đang hiệu lực (tối đa 30). Đặt ending_within_days để chỉ lấy hợp đồng sắp hết hạn trong số ngày đó.",
    input: z.object({ ending_within_days: z.number().int().min(0).max(365).optional() }).strict(),
    async run(ctx, args) {
      let rows = await ctx.ds.listContracts(ownerOf(ctx), { status: "active" });
      if (args.ending_within_days !== undefined) {
        rows = rows.filter((c) => c.daysUntilEnd >= 0 && c.daysUntilEnd <= args.ending_within_days!);
      }
      rows = [...rows].sort((a, b) => a.daysUntilEnd - b.daysUntilEnd);
      return {
        total: rows.length,
        contracts: rows.slice(0, LIST_LIMIT).map((c) => ({
          contractNo: c.contract_no,
          room: c.roomCode,
          property: c.propertyName,
          tenant: c.primaryTenantName,
          start: c.start_date,
          end: c.end_date,
          daysUntilEnd: c.daysUntilEnd,
          rentVND: currentRent(c),
          status: CONTRACT_STATUS[c.status].label,
        })),
      };
    },
  }),
  tool({
    name: "list_maintenance",
    label: "Đang xem yêu cầu sửa chữa",
    description: "Yêu cầu sửa chữa (tối đa 30). open_only=true chỉ lấy yêu cầu chưa xử lý xong.",
    input: z.object({ open_only: z.boolean().optional() }).strict(),
    async run(ctx, args) {
      let rows = await ctx.ds.listMaintenanceRequests(ownerOf(ctx));
      if (args.open_only) rows = rows.filter((m) => OPEN_MAINTENANCE.has(m.status));
      return {
        total: rows.length,
        requests: rows.slice(0, LIST_LIMIT).map((m) => ({
          title: m.title,
          room: m.roomCode,
          property: m.propertyName,
          priority: MAINTENANCE_PRIORITY[m.priority].label,
          status: MAINTENANCE_STATUS[m.status].label,
          assignee: m.assigneeName,
          createdAt: m.created_at.slice(0, 10),
        })),
      };
    },
  }),
  tool({
    name: "get_revenue",
    label: "Đang xem doanh thu",
    description: "Doanh thu theo tháng: tiền đã lập hóa đơn và tiền đã thu, trong N tháng gần nhất (1–12).",
    input: z.object({ months: z.number().int().min(1).max(12) }).strict(),
    async run(ctx, args) {
      const points = await ctx.ds.getRevenueReport(ownerOf(ctx), { months: args.months });
      return points.map((p) => ({ month: p.period.slice(0, 7), invoicedVND: p.invoicedAmount, collectedVND: p.collectedAmount }));
    },
  }),
] as const;

// ───────────────────────────── Tenant side ─────────────────────────────

export const TENANT_TOOLS = [
  tool({
    name: "get_my_home",
    label: "Đang xem phòng của bạn",
    description: "Thông tin phòng đang thuê của người dùng: mã phòng, giá thuê, ngày hết hạn hợp đồng, tiền còn nợ, hóa đơn kỳ này, chỉ số điện nước gần nhất.",
    input: z.object({}).strict(),
    async run(ctx) {
      const h = await ctx.ds.getTenantHome(userOf(ctx));
      if (!h) return { found: false };
      const reading = (t: "electricity" | "water") => {
        const r = h.latestReadings[t];
        return r ? { period: r.period.slice(0, 7), previous: r.previous_value, current: r.current_value, used: calcConsumption(r) } : null;
      };
      return {
        found: true,
        today: todayVN(),
        room: h.room ? { code: h.room.code, property: h.room.propertyName, building: h.room.buildingName, rentVND: h.room.base_rent_amount } : null,
        contract: h.contract ? { contractNo: h.contract.contract_no, start: h.contract.start_date, end: h.contract.end_date, daysUntilEnd: h.contract.daysUntilEnd } : null,
        outstandingVND: h.outstandingAmount,
        currentInvoice: h.currentInvoice
          ? {
              invoiceNo: h.currentInvoice.invoice_no,
              period: h.currentInvoice.period.slice(0, 7),
              dueDate: h.currentInvoice.due_date,
              totalVND: h.currentInvoice.total_amount,
              outstandingVND: h.currentInvoice.outstandingAmount,
              status: invoiceStatusText(h.currentInvoice),
            }
          : null,
        openMaintenance: h.openMaintenance,
        electricity: reading("electricity"),
        water: reading("water"),
      };
    },
  }),
  tool({
    name: "list_my_invoices",
    label: "Đang xem hóa đơn của bạn",
    description: "Các hóa đơn của người dùng (mới nhất trước, tối đa 12): kỳ, hạn đóng, tổng tiền, đã trả, còn nợ, trạng thái.",
    input: z.object({}).strict(),
    async run(ctx) {
      const rows = await ctx.ds.listTenantInvoices(userOf(ctx));
      return rows.slice(0, 12).map((i) => ({
        invoiceNo: i.invoice_no,
        period: i.period.slice(0, 7),
        dueDate: i.due_date,
        totalVND: i.total_amount,
        paidVND: i.paid_amount,
        outstandingVND: i.outstandingAmount,
        status: invoiceStatusText(i),
      }));
    },
  }),
  tool({
    name: "explain_my_invoice",
    label: "Đang xem chi tiết hóa đơn",
    description: "Chi tiết từng khoản của một hóa đơn (tiền phòng, điện, nước, dịch vụ...). Truyền invoice_no lấy từ list_my_invoices; bỏ trống để lấy hóa đơn mới nhất.",
    input: z.object({ invoice_no: z.string().max(40).optional() }).strict(),
    async run(ctx, args) {
      const userId = userOf(ctx);
      const list = await ctx.ds.listTenantInvoices(userId);
      const target = args.invoice_no ? list.find((i) => i.invoice_no === args.invoice_no) : list[0];
      if (!target) return { found: false };
      const d = await ctx.ds.getTenantInvoice(userId, target.id);
      if (!d) return { found: false };
      return {
        found: true,
        invoiceNo: d.invoice_no,
        period: d.period.slice(0, 7),
        dueDate: d.due_date,
        status: invoiceStatusText(d),
        items: [...d.items]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((it) => ({ description: it.description, quantity: it.quantity, unitPriceVND: it.unit_price_amount, amountVND: it.amount })),
        discountVND: d.discount_amount,
        totalVND: d.total_amount,
        paidVND: d.paid_amount,
        outstandingVND: d.outstandingAmount,
      };
    },
  }),
  tool({
    name: "list_my_maintenance",
    label: "Đang xem yêu cầu sửa chữa",
    description: "Các yêu cầu sửa chữa người dùng đã gửi và trạng thái xử lý.",
    input: z.object({}).strict(),
    async run(ctx) {
      const rows = await ctx.ds.listTenantMaintenance(userOf(ctx));
      return rows.slice(0, 20).map((m) => ({
        title: m.title,
        status: MAINTENANCE_STATUS[m.status].label,
        priority: MAINTENANCE_PRIORITY[m.priority].label,
        createdAt: m.created_at.slice(0, 10),
      }));
    },
  }),
] as const;

export type AiAudience = "owner" | "tenant";

export function toolsFor(audience: AiAudience): readonly AiTool[] {
  return (audience === "owner" ? OWNER_TOOLS : TENANT_TOOLS) as readonly AiTool[];
}

/** Claude tool definitions generated from the zod schemas (single source of truth). */
function jsonSchemaOf(t: AiTool): Record<string, unknown> {
  const schema = { ...(z.toJSONSchema(t.input, { io: "input" }) as Record<string, unknown>) };
  delete schema.$schema;
  return schema;
}

/** Claude tool definitions (Messages API). */
export function toolDefinitions(tools: readonly AiTool[]): Anthropic.Beta.BetaTool[] {
  return tools.map((t) => ({ name: t.name, description: t.description, input_schema: jsonSchemaOf(t) as Anthropic.Beta.BetaTool.InputSchema }));
}

/** Gemini function declarations — the same zod schemas, sent as JSON Schema (`parametersJsonSchema`). */
export function geminiFunctionDeclarations(tools: readonly AiTool[]): FunctionDeclaration[] {
  return tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: jsonSchemaOf(t) }));
}
