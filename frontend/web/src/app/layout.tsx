import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Plus_Jakarta_Sans } from "next/font/google";
import { semanticColors } from "@smarthost/config";
import { Toaster } from "@/components/ui/toaster";
import { AppCanvas } from "@/components/layout/app-canvas";
import { TelemetryReporter } from "@/components/shared/telemetry-reporter";
import { MotionProvider } from "@/components/motion/motion-provider";
import { FpsOverlay } from "@/components/motion/fps-overlay";
import { motionScript } from "@/lib/motion";
import "./globals.css";

// Brand type system (packages/config typography): Be Vietnam Pro for text, Plus Jakarta Sans for display
// (headings, big money figures). Both with the Vietnamese subset.
const sans = Be_Vietnam_Pro({
  variable: "--font-brand-sans",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});
const display = Plus_Jakarta_Sans({
  variable: "--font-brand-display",
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Homi — Quản lý nhà trọ", template: "%s · Homi" },
  description:
    "Homi — quản lý phòng, người thuê, hợp đồng, điện nước, hóa đơn và thu tiền qua VietQR trên một ứng dụng.",
  applicationName: "Homi",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: semanticColors.light.background },
    { media: "(prefers-color-scheme: dark)", color: semanticColors.dark.background },
  ],
};

const themeScript = `(function(){try{var t=localStorage.getItem('sh-theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark')}catch(e){}})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript + ";" + motionScript }} />
      </head>
      <body className="min-h-dvh antialiased">
        <AppCanvas />
        <MotionProvider>
          {children}
          <Toaster />
        </MotionProvider>
        <TelemetryReporter />
        <FpsOverlay />
      </body>
    </html>
  );
}
