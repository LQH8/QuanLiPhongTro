import { NextResponse, type NextRequest } from "next/server";
import { refreshSupabaseSession } from "@/lib/supabase/proxy-session";

const PROTECTED = ["/dashboard", "/portal", "/admin"];
const REQUEST_ID_HEADER = "x-request-id";
const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST", "OPTIONS"]);

/**
 * Coarse gate only: assigns a request id (trace), refreshes the Supabase session and bounces anonymous users
 * away from protected areas. Role checks happen again in each layout/page and every server action (defense in depth).
 */
export async function proxy(request: NextRequest) {
  // SEC-018: methods the app never serves (TRACE, PUT, DELETE, …) end here with a plain 405 — before they reach
  // request cloning that throws on TRACE and logs a stack trace per request.
  if (!ALLOWED_METHODS.has(request.method)) {
    return new NextResponse(null, { status: 405, headers: { Allow: [...ALLOWED_METHODS].join(", ") } });
  }
  // Trace id is always minted here (SEC-015): a client-supplied x-request-id is never propagated as our trace id.
  const requestId = crypto.randomUUID();
  request.headers.set(REQUEST_ID_HEADER, requestId);

  const { pathname, search } = request.nextUrl;
  const isProtected = PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const withId = (res: NextResponse) => {
    res.headers.set(REQUEST_ID_HEADER, requestId);
    return res;
  };
  const toLogin = () => {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return withId(NextResponse.redirect(url));
  };

  // Auth emails whose redirect URL is not allow-listed in Supabase land on the Site URL root: hand them to the handler.
  if (pathname === "/" && ["code", "error_code"].some((k) => request.nextUrl.searchParams.has(k))) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/confirm";
    return withId(NextResponse.redirect(url));
  }

  // API routes authenticate themselves (webhook key, cron secret, bearer) — no session refresh round-trip.
  if (pathname.startsWith("/api/")) return withId(NextResponse.next({ request }));

  if (process.env.DATA_MODE === "demo") {
    if (isProtected && !request.cookies.get("sh_demo_role")?.value) return toLogin();
    return withId(NextResponse.next({ request }));
  }

  const { response, userId } = await refreshSupabaseSession(request);
  if (isProtected && !userId) return toLogin();
  return withId(response);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw\\.js$|manifest\\.webmanifest$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
