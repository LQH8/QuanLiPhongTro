/**
 * Post-login redirect target validation (SEC-003). Dependency-free on purpose so it runs in the browser, on the
 * server and in tests/security/web-attacks.mjs.
 *
 * Accepts only a same-origin path inside the app's own areas. Parsing is done with the WHATWG URL parser — the
 * same one the browser and Next's router use — so tricks like `/\evil.example`, `/<TAB>/evil.example`,
 * `//evil.example`, `javascript:` or encoded variants cannot resolve to another origin.
 */
// "/invitations": invitees sign in (or confirm a new account) and come back to accept — the page itself re-checks the
// session and only lists invitations addressed to the caller's confirmed email.
export const SAFE_REDIRECT_PREFIXES = ["/dashboard", "/portal", "/admin", "/onboarding", "/invitations"] as const;

const CONTROL_CHARS = /[\u0000-\u001F\u007F\\]/;

export function safeRedirectPath(next: string | null | undefined, origin: string): string | null {
  if (!next || next.length > 512) return null;
  // reject raw backslashes and control characters before the URL parser silently normalises them
  if (CONTROL_CHARS.test(next)) return null;
  if (!next.startsWith("/") || next.startsWith("//")) return null;
  let url: URL;
  let base: URL;
  try {
    base = new URL(origin);
    url = new URL(next, base);
  } catch {
    return null;
  }
  if (url.origin !== base.origin) return null;
  const path = url.pathname;
  const allowed = SAFE_REDIRECT_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
  return allowed ? path + url.search + url.hash : null;
}
