import type { Workplace } from "@smarthost/types";

/** Which landlord a person employed by several is working for now. Holds an owner id; checked against the database. */
export const WORKPLACE_COOKIE = "homi_workplace";

/** Rows of public.my_workplaces(); anything unexpected is dropped (missing function → null → no choices). */
export function parseWorkplaces(data: unknown): Workplace[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((r: { owner_id?: unknown; owner_name?: unknown; role?: unknown; locked?: unknown }) =>
    typeof r.owner_id === "string" && (r.role === "MANAGER" || r.role === "STAFF")
      ? [{ ownerId: r.owner_id, ownerName: typeof r.owner_name === "string" ? r.owner_name : "Chủ nhà", role: r.role, locked: r.locked === true }]
      : [],
  );
}

/** The chosen one while it is still open, else the first open one, else the first (locked) one. */
export function pickWorkplace(all: Workplace[], wanted: string | undefined): Workplace | null {
  return all.find((w) => w.ownerId === wanted && !w.locked) ?? all.find((w) => !w.locked) ?? all[0] ?? null;
}
