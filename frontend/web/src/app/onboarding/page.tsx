import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { homePathFor } from "@smarthost/shared";
import { Mail, QrCode, UserRound } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyIllustration } from "@/components/ui/illustrations";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/layout/logo";
import { FadeIn, Stagger } from "@/components/motion/stagger";
import { requireUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { signOutAction } from "@/lib/server/auth-actions";
import { getMyInvitations } from "@/lib/invitations";
import { InvitationList } from "@/components/shared/invitation-list";
import { VividCanvas } from "@/components/layout/app-canvas";

export const metadata = { title: "Hoàn tất tài khoản" };

/** Signed in but no role yet (tenant not linked to a contract, staff before accepting the invite). */
export default function OnboardingPage() {
  return (
    <main id="main" className="relative isolate flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <VividCanvas />
      <Logo />
      <Suspense>
        <OnboardingBody />
      </Suspense>
    </main>
  );
}

const WAYS = [
  { icon: UserRound, tone: "bg-success-strong text-on-strong", title: "Bạn là người thuê", text: "Nhờ chủ nhà tạo lời mời bằng đúng email bạn đăng nhập. Lời mời sẽ hiện ở trang này (mục Lời mời) để bạn bấm nhận." },
  { icon: QrCode, tone: "bg-info text-on-strong", title: "Có mã QR dán ở phòng", text: "Quét mã bằng camera điện thoại để mở đúng phòng của bạn." },
  { icon: Mail, tone: "bg-brand text-brand-foreground", title: "Bạn là nhân viên", text: "Chủ nhà tạo lời mời bằng email của bạn rồi gửi bạn liên kết (Homi không tự gửi email). Đăng nhập bằng email đó và nhận lời mời." },
];

/** An employee whose access the landlord locked has no role left; say so instead of "no role yet". */
async function isLockedEmployee(userId: string): Promise<boolean> {
  if (isDemoMode()) return false;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return false;
  const { data } = await supabase.from("employees").select("id").eq("user_id", userId).eq("status", "disabled").limit(1);
  return !!data?.length;
}

async function OnboardingBody() {
  const user = await requireUser();
  const home = homePathFor(user.roles);
  if (home !== "/onboarding") redirect(home);
  const [invitations, locked] = await Promise.all([getMyInvitations(), isLockedEmployee(user.id)]);
  return (
    <FadeIn className="mt-6 w-full max-w-lg rounded-3xl border border-border bg-surface px-5 py-8 text-center shadow-lift sm:px-8">
      <EmptyIllustration className="mx-auto h-28 w-auto" />
      <h1 className="mt-3 font-display text-[28px] font-extrabold tracking-tight text-primary">{locked ? "Tài khoản nhân viên đang bị khóa" : "Tài khoản chưa có vai trò"}</h1>
      {locked ? <p className="mt-3 rounded-xl bg-warning-soft px-3 py-2.5 text-[15px] text-warning-strong">Chủ nhà đã tạm khóa quyền truy cập của bạn. Liên hệ chủ nhà để được mở lại.</p> : null}
      {invitations.length ? (
        <section className="mt-5 text-left" aria-labelledby="onb-inv">
          <h2 id="onb-inv" className="mb-2.5 text-[17px] font-bold text-foreground">Bạn có {invitations.length} lời mời</h2>
          <InvitationList items={invitations} />
        </section>
      ) : null}
      <p className="mt-5 text-[15px] text-muted-foreground-subtle">Xin chào {user.fullName}. {invitations.length ? "Hoặc chọn trường hợp của bạn:" : "Chọn trường hợp của bạn để tiếp tục:"}</p>
      <Stagger as="ol" className="mt-6 space-y-2.5 text-left">
        {WAYS.map((w) => (
          <li key={w.title} className="flex items-start gap-3 rounded-2xl bg-surface-muted p-4">
            <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", w.tone)} aria-hidden>
              <w.icon className="size-5" />
            </span>
            <span>
              <span className="block text-[15px] font-bold text-foreground">{w.title}</span>
              <span className="mt-0.5 block text-[15px] text-muted-foreground-subtle">{w.text}</span>
            </span>
          </li>
        ))}
      </Stagger>
      <div className="mt-7 grid grid-cols-2 gap-3">
        <Link href="/" className={buttonVariants({ variant: "secondary", size: "lg" })}>Trang chủ</Link>
        <form action={signOutAction}>
          <button type="submit" className={cn(buttonVariants({ size: "lg" }), "w-full")}>Đăng xuất</button>
        </form>
      </div>
    </FadeIn>
  );
}
