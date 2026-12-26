import { Building2, ClipboardList, ShieldCheck, UserRound } from "lucide-react";
import { DEMO_ROLES, DEMO_ROLE_INFO } from "@/lib/auth/demo";
import { enterDemoAction } from "@/lib/server/auth-actions";
import { DemoRoleSubmit } from "./demo-role-submit";

/** One colour family per role, so the four doors read apart at a glance (colour + icon + text). */
const LOOK: Record<(typeof DEMO_ROLES)[number], { icon: typeof Building2; card: string; tile: string; short: string }> = {
  OWNER: { icon: Building2, card: "hover:border-brand/50 aria-busy:border-brand", tile: "bg-brand text-brand-foreground", short: "Toàn quyền khu trọ" },
  MANAGER: { icon: ClipboardList, card: "hover:border-info/50 aria-busy:border-info", tile: "bg-info text-on-strong", short: "Vận hành hằng ngày" },
  TENANT: { icon: UserRound, card: "hover:border-success/50 aria-busy:border-success", tile: "bg-success-strong text-on-strong", short: "Hóa đơn, sửa chữa" },
  SUPER_ADMIN: { icon: ShieldCheck, card: "hover:border-primary/40 aria-busy:border-primary", tile: "bg-primary text-primary-foreground", short: "Xác minh, giao dịch" },
};

/** Demo mode only: one tap per sample role. Button names start with the role label (e2e relies on it). */
export function DemoLogin() {
  return (
    <section aria-labelledby="demo-title" className="rounded-2xl bg-surface-muted p-3 ring-1 ring-inset ring-border sm:p-4">
      <h2 id="demo-title" className="flex items-center justify-between gap-2 px-1 text-[15px] font-bold text-foreground">
        Vào nhanh bản demo
        <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-[12px] font-bold text-warning-strong">Dữ liệu mẫu</span>
      </h2>
      <div className="mt-3 grid auto-rows-fr grid-cols-2 gap-2.5">
        {DEMO_ROLES.map((role) => {
          const look = LOOK[role];
          const Icon = look.icon;
          return (
            <form key={role} action={enterDemoAction} className="h-full">
              <input type="hidden" name="role" value={role} />
              <DemoRoleSubmit className={look.card}>
                <span className={`grid size-10 place-items-center rounded-xl ${look.tile}`} aria-hidden>
                  <Icon className="size-5" />
                </span>
                <span className="mt-2 block text-[15px] font-bold leading-tight text-foreground">{DEMO_ROLE_INFO[role].label}</span>
                <span className="mt-0.5 block text-[13px] leading-tight text-muted-foreground">{look.short}</span>
              </DemoRoleSubmit>
            </form>
          );
        })}
      </div>
    </section>
  );
}
