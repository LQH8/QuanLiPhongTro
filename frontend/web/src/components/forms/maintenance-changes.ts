import type { z } from "zod";
import type { maintenanceUpdateSchema } from "@smarthost/schemas";
import type { MaintenanceCurrent } from "./operations-forms";

type UpdateInput = z.input<typeof maintenanceUpdateSchema>;

/** Only the fields that differ from what is stored, so saving one change never rewrites the others. */
export function changedMaintenance(v: UpdateInput, current: MaintenanceCurrent): UpdateInput {
  const out: UpdateInput = { requestId: v.requestId };
  if (v.status && v.status !== current.status) out.status = v.status;
  const assignee = v.assignedEmployeeId || null;
  if (assignee !== current.assigneeId) out.assignedEmployeeId = assignee;
  const cost = v.costAmount ?? null;
  if (cost !== current.costAmount) out.costAmount = cost;
  const note = v.note?.trim() || null;
  if (note !== (current.note || null)) out.note = note;
  return out;
}
