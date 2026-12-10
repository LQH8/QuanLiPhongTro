"use server";

import { revalidatePath } from "next/cache";
import { mutations } from "@smarthost/api-client";
import { reviewVerificationSchema } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { guardedAction } from "./action";

export async function reviewVerificationAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction(
    { capability: "admin.manage", schema: reviewVerificationSchema, input },
    async ({ supabase }, _raw, parsed) => {
      const result = await mutations.reviewOwnerVerification(supabase, parsed);
      if (result.ok) revalidatePath("/admin/verifications");
      return result;
    },
  );
}
