/** Landlord's own costs (20270104000300). Never edited or deleted: a wrong one is voided and typed again. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { expenseInputSchema, voidExpenseSchema, type ExpenseInput } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { fail, fromPostgrestError, ok } from "../errors";

type Id = { id: string };

export async function recordExpense(c: SupabaseClient, ownerId: string, input: ExpenseInput): Promise<ActionResult<Id>> {
  const p = expenseInputSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION_ERROR", p.error.issues[0]?.message ?? "Vui lòng kiểm tra lại thông tin.");
  const d = p.data;
  const { error } = await c.rpc("record_expense", {
    p_id: d.id,
    p_owner_id: ownerId,
    p_property_id: d.propertyId,
    p_category: d.category,
    p_amount: d.amount,
    p_spent_on: d.spentOn,
    p_note: d.note,
  });
  return error ? fromPostgrestError(error) : ok({ id: d.id });
}

export async function voidExpense(c: SupabaseClient, input: { expenseId: string; reason: string }): Promise<ActionResult<Id>> {
  const p = voidExpenseSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION_ERROR", p.error.issues[0]?.message ?? "Vui lòng kiểm tra lại thông tin.");
  const { error } = await c.rpc("void_expense", { p_expense_id: p.data.expenseId, p_reason: p.data.reason });
  return error ? fromPostgrestError(error) : ok({ id: p.data.expenseId });
}
