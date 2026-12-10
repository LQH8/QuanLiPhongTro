import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { homePathFor } from "@smarthost/shared";
import { Mail, UserRound, UserRoundCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/layout/logo";
import { FadeIn, Stagger } from "@/components/motion/stagger";
import { requireUser } from "@/lib/auth/session";
import { signOutAction } from "@/lib/server/auth-actions";

export const metadata = { title: "Hoàn tất tài khoản" };

export default function OnboardingPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-12 text-center">
      <Logo />
      <Suspense>
        <OnboardingBody />
      </Suspense>
    </main>
  );
}

async function OnboardingBody() {
  const user = await requireUser();
  const home = homePathFor(user.roles);
  if (home !== "/onboarding") redirect(home);
  return (
    <FadeIn className="mt-6 w-full max-w-md rounded-2xl border border-border bg-surface px-5 py-7 shadow-card sm:px-8">
      <IconTile icon={UserRoundCheck} tone="amber" size="lg" className="mx-auto" />
      <h1 className="mt-4 text-2xl font-semibold text-foreground">Tài khoản chưa có vai trò</h1>
      <Stagger as="ol" className="mt-5 space-y-3 text-left text-[15px]">
        <li className="flex items-center gap-3 rounded-xl bg-surface-muted px-4 py-3">
          <IconTile icon={UserRound} tone="green" size="sm" className="bg-surface" />
          <span>Người thuê: nhờ chủ nhà thêm bạn vào hợp đồng</span>
        </li>
        <li className="flex items-center gap-3 rounded-xl bg-surface-muted px-4 py-3">
          <IconTile icon={Mail} tone="blue" size="sm" className="bg-surface" />
          <span>Nhân viên: mở lại link mời trong email</span>
        </li>
      </Stagger>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Link href="/" className={buttonVariants({ variant: "secondary", size: "lg" })}>Trang chủ</Link>
        <form action={signOutAction}>
          <button type="submit" className={cn(buttonVariants({ size: "lg" }), "w-full")}>Đăng xuất</button>
        </form>
      </div>
    </FadeIn>
  );
}
