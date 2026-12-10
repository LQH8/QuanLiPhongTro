import Link from "next/link";
import { Suspense } from "react";
import { QrCode, TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";
import { Logo } from "@/components/layout/logo";

export const metadata = { title: "Mã QR phòng", robots: { index: false } };

/**
 * Landing for printed room QR codes (/r/<opaque token>). The token is random and only its hash is stored
 * (room_qr_codes.token_hash); this page never reveals room data to anonymous visitors — the user signs in
 * and the portal shows their own room under RLS.
 */
export default function RoomQrPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <div className="flex min-h-dvh flex-col items-center bg-background px-4 py-8 sm:py-12">
      <Logo className="mb-6" />
      <main id="main" className="w-full max-w-md">
        <div className="rounded-2xl border border-border bg-surface px-5 py-7 text-center shadow-card sm:px-8">
          <Suspense>
            <TokenBody params={params} />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

async function TokenBody({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = /^[A-Za-z0-9_-]{16,64}$/.test(token);
  return valid ? (
    <>
      <IconTile icon={QrCode} tone="blue" size="lg" className="mx-auto" />
      <h1 className="mt-4 text-2xl font-semibold text-foreground">Mã QR phòng</h1>
      <p className="mt-1 text-[15px] text-muted-foreground-subtle">Đăng nhập để xem hóa đơn và báo sửa chữa.</p>
      <div className="mt-6 grid gap-2.5">
        <Link href="/login?next=/portal" className={buttonVariants({ size: "xl" })}>Đăng nhập</Link>
        <Link href="/register" className={buttonVariants({ variant: "secondary", size: "lg" })}>Tạo tài khoản người thuê</Link>
      </div>
    </>
  ) : (
    <>
      <IconTile icon={TriangleAlert} tone="red" size="lg" className="mx-auto" />
      <h1 className="mt-4 text-2xl font-semibold text-foreground">Mã QR không hợp lệ</h1>
      <p className="mt-1 text-[15px] text-muted-foreground-subtle">Liên hệ chủ nhà để nhận mã mới.</p>
    </>
  );
}
