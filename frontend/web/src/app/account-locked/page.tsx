import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock, LogOut } from "lucide-react";
import { formatDateTime } from "@smarthost/shared";
import { Logo } from "@/components/layout/logo";
import { VividCanvas } from "@/components/layout/app-canvas";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageSkeleton } from "@/components/ui/skeleton";
import { getSessionUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { signOutAction } from "@/lib/server/auth-actions";

export const metadata = { title: "Tài khoản đang bị khóa" };

/**
 * Where owner-side users land when a platform admin locked the owner account (requireOwnerUser → here).
 * Nothing was deleted; renters keep their portal. The reason is shown to the owner only (my_account_lock()).
 */
export default function AccountLockedPage() {
  return (
    <main id="main" className="relative isolate flex min-h-dvh flex-col items-center px-4 py-10 sm:py-14">
      <VividCanvas />
      <Logo />
      <Suspense fallback={<div className="mt-6 w-full max-w-lg"><PageSkeleton /></div>}>
        <LockedBody />
      </Suspense>
    </main>
  );
}

async function LockedBody() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!user.accountLocked) redirect("/");
  const supabase = await createSupabaseServerClient();
  const { data } = supabase ? await supabase.rpc("my_account_lock").maybeSingle() : { data: null };
  const lock = data as { locked_at: string | null; locked_reason: string | null } | null;
  return (
    <section className="mt-6 w-full max-w-lg rounded-3xl border border-danger/30 bg-surface px-5 py-7 shadow-lift sm:px-8" aria-labelledby="locked-title">
      <span className="grid size-14 place-items-center rounded-2xl bg-danger-soft text-danger-strong">
        <Lock className="size-7" aria-hidden />
      </span>
      <h1 id="locked-title" className="mt-4 font-display text-[28px] font-extrabold tracking-tight text-primary">
        Tài khoản đang bị khóa
      </h1>
      <p className="mt-2 text-[15px] text-muted-foreground-subtle">
        Quản trị Homi đã tạm khóa tài khoản chủ nhà này. Bạn và nhân viên tạm thời không dùng được trang quản lý. Dữ liệu vẫn được giữ nguyên;
        người thuê vẫn xem được hóa đơn và thanh toán như bình thường.
      </p>
      {lock?.locked_reason ? (
        <div className="mt-4 rounded-2xl bg-danger-soft px-4 py-3 text-[15px] text-danger-strong">
          <p className="font-bold">Lý do</p>
          <p>{lock.locked_reason}</p>
          {lock.locked_at ? <p className="mt-1 text-[13px]">Từ {formatDateTime(lock.locked_at)}</p> : null}
        </div>
      ) : null}
      <p className="mt-4 text-[15px]">Liên hệ bộ phận hỗ trợ Homi để được mở khóa.</p>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {user.roles.includes("TENANT") ? (
          <Link href="/portal" className={buttonVariants({ variant: "secondary" })}>
            Sang cổng người thuê
          </Link>
        ) : null}
        <form action={signOutAction}>
          <Button type="submit" variant="outline" className="w-full">
            <LogOut aria-hidden /> Đăng xuất
          </Button>
        </form>
      </div>
    </section>
  );
}
