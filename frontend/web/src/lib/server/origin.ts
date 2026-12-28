/**
 * Origin for links that leave the screen (printed QR stickers). A configured SITE_URL wins: a sticker printed from
 * localhost, a LAN address or a preview deployment would otherwise point there for as long as it stays on the wall.
 */
export function siteOrigin(configured: string | undefined, h: Headers): string {
  if (configured) return new URL(configured).origin;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
