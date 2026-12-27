import Link from "next/link";
import { Suspense } from "react";
import { AuthSwitchLink, SignUpForm } from "@/components/forms/auth-forms";
import { AuthConfigNotice } from "@/components/shared/config-notice";
import { getInvitationPreview, inviteIdOf } from "@/lib/invitations";
import { sp, type SearchParams } from "@/lib/page";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { AuthHeading } from "../auth-heading";

export const metadata = { title: "Đăng ký" };

/** From an employee's personal link the invited name and email are filled in (they are not put in the address). */
async function RegisterForm({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeRedirectPath(sp(params, "next"), "https://homi.invalid");
  const id = next ? inviteIdOf(new URL(next, "https://homi.invalid").searchParams.get("invite") ?? undefined) : null;
  const preview = id ? await getInvitationPreview(id) : null;
  // key: switching the kind of account on this same page must start the form over, not keep the old account type
  return <SignUpForm key={sp(params, "as") ?? ""} prefill={preview ? { fullName: preview.fullName, email: preview.email } : undefined} />;
}

export default function RegisterPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-5 lg:space-y-4">
      <AuthHeading title="Tạo tài khoản" sub="Miễn phí tới 10 phòng, không cần thẻ. Mất khoảng 1 phút." />
      <AuthConfigNotice action="register" />
      <Suspense>
        <RegisterForm searchParams={searchParams} />
      </Suspense>
      <p className="text-center text-[15px] text-muted-foreground-subtle">
        Đã có tài khoản?{" "}
        <Suspense fallback={<Link href="/login" className="font-bold text-secondary hover:underline">Đăng nhập</Link>}>
          <AuthSwitchLink to="/login">Đăng nhập</AuthSwitchLink>
        </Suspense>
      </p>
    </div>
  );
}
