"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { WORKPLACE_COOKIE } from "@/lib/auth/workplace";

/** An employee of several landlords picks where to work now. An id outside their open workplaces changes nothing. */
export async function switchWorkplaceAction(ownerId: string): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.workplaces?.some((w) => w.ownerId === ownerId && !w.locked)) {
    (await cookies()).set(WORKPLACE_COOKIE, ownerId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 180, secure: process.env.NODE_ENV === "production" });
    revalidatePath("/", "layout");
  }
  redirect("/dashboard");
}
