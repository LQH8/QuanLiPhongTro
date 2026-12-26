import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { RECOVERY_COOKIE, RECOVERY_MAX_AGE } from "@/lib/auth/recovery";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const OTP_TYPES: readonly EmailOtpType[] = ["recovery", "signup", "email"];

/**
 * Landing point of Supabase Auth emails. Two link shapes:
 *   ?code=…                     default email template (PKCE — only works in the browser that asked for the email)
 *   ?token_hash=…&type=recovery custom email template (works on any device)
 * A reset link opens a session, then the new-password form. Every failure ends on /login with one explanation.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const to = (path: string) => {
    const res = NextResponse.redirect(new URL(path, request.nextUrl.origin));
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Referrer-Policy", "no-referrer");
    return res;
  };
  const failed = () => to("/login?link=failed");

  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = OTP_TYPES.find((t) => t === params.get("type"));
  if (!code && !(tokenHash && type)) return failed();
  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed();

  let userId: string | undefined;
  let recovery = false;
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return failed();
    userId = data.user?.id;
    recovery = (data as { redirectType?: string | null }).redirectType === "recovery";
  } else if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) return failed();
    userId = data.user?.id;
    recovery = type === "recovery";
  }
  if (!userId) return failed();
  if (!recovery) return to("/login?link=confirmed");

  (await cookies()).set(RECOVERY_COOKIE, userId, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: RECOVERY_MAX_AGE, secure: process.env.NODE_ENV === "production",
  });
  return to("/reset-password");
}
