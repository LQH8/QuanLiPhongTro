import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
/** HTTPS-only deployments (Vercel, or ENABLE_HSTS=1 behind a TLS proxy). Never on plain-http localhost. */
const httpsDeployment = process.env.VERCEL === "1" || process.env.ENABLE_HSTS === "1";

function originOf(url: string | undefined): string | null {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
}
const supabase = originOf(process.env.NEXT_PUBLIC_SUPABASE_URL);

/**
 * Content-Security-Policy (SEC-004). This app uses Cache Components / Partial Prerendering, which Next.js documents
 * as incompatible with nonce-based CSP (the static shell is built before any request/nonce exists) — see
 * node_modules/next/dist/docs/app/guides/content-security-policy.md "Static vs Dynamic Rendering with CSP".
 * So scripts need 'unsafe-inline' (Next's inline RSC payload); everything else is locked to this origin + Supabase.
 * Trade-off recorded in docs/SECURITY_REMEDIATION_REPORT.md. React escaping remains the primary XSS defence.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${supabase ? ` ${supabase}` : ""}`,
  "font-src 'self'",
  `connect-src 'self'${supabase ? ` ${supabase} ${supabase.replace(/^http/, "ws")}` : ""}${isDev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  ...(httpsDeployment ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(httpsDeployment ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@smarthost/types", "@smarthost/schemas", "@smarthost/shared", "@smarthost/api-client", "@smarthost/config"],
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
