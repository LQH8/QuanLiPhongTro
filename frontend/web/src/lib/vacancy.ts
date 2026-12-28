import "server-only";
import { cache } from "react";
import { mutations } from "@smarthost/api-client";
import type { PublicListing } from "@smarthost/types";
import { getDataSource } from "@/lib/data";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const DEMO_SLUG = "demo";
const DEMO_OWNER = "00000000-0000-4000-8000-000000000001";

/** The open listing behind a slug, or null (unknown, malformed or switched off). Demo has one sample page. */
export const publicListing = cache(async (slug: string): Promise<PublicListing | null> => {
  if (isDemoMode()) {
    if (slug !== DEMO_SLUG) return null;
    const ds = await getDataSource();
    const [p] = await ds.listProperties(DEMO_OWNER);
    if (!p) return null;
    const rooms = (await ds.listRooms(DEMO_OWNER, { propertyId: p.id })).filter((r) => r.status === "vacant");
    return {
      name: p.name,
      address: p.address,
      ward: p.ward,
      district: p.district,
      province: p.province,
      phone: "0900000000",
      intro: null,
      rooms: rooms.map((r) => ({
        id: r.id,
        code: r.code,
        building: r.buildingName,
        area: r.area_m2,
        rent: r.base_rent_amount,
        deposit: r.deposit_amount,
        maxOccupants: r.max_occupants,
        amenities: r.amenities,
      })),
    };
  }
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const r = await mutations.getPublicListing(supabase, slug);
  if (!r.ok) throw new Error("public listing unavailable"); // route error boundary, not a false "link is off"
  return r.data;
});
