import type { MetadataRoute } from "next";
import { semanticColors } from "@smarthost/config";

/** Lets phones add Homi to the home screen. iPhone only allows push notifications for sites installed this way. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Homi — Quản lý nhà trọ",
    short_name: "Homi",
    description: "Hóa đơn, hợp đồng, điện nước và sửa chữa nhà trọ.",
    lang: "vi",
    // renters and admins are sent on to their own area
    start_url: "/dashboard",
    display: "standalone",
    background_color: semanticColors.light.background,
    theme_color: semanticColors.light.background,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
