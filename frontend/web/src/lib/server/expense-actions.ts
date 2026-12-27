"use server";

/** "Ghi chi phí" on the report page. Who may write is decided again by the database function. */
import { revalidatePath } from "next/cache";
import { mutations } from "@smarthost/api-client";
import { expenseInputSchema, voidExpenseSchema } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { guardedAction, requireOwnerId } from "./action";

const refresh = <T,>(r: ActionResult<T>) => {
  if (r.ok) revalidatePath("/dashboard/reports");
  return r;
};

export async function recordExpenseAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "report.view", schema: expenseInputSchema, input }, async ({ user, supabase }, raw) =>
    refresh(await mutations.recordExpense(supabase, requireOwnerId(user), raw)),
  );
}

export async function voidExpenseAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "report.view", schema: voidExpenseSchema, input }, async ({ user, supabase }, raw) => {
    requireOwnerId(user);
    return refresh(await mutations.voidExpense(supabase, raw));
  });
}
