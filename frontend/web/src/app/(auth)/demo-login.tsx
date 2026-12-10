import { Building2, ClipboardList, ShieldCheck, UserRound } from "lucide-react";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { DEMO_ROLES, DEMO_ROLE_INFO, type DemoRole } from "@/lib/auth/demo";
import { enterDemoAction } from "@/lib/server/auth-actions";
import { DemoRoleSubmit } from "./demo-role-submit";

const LOOK: Record<DemoRole, { icon: typeof Building2; tone: TileTone }> = {
  OWNER: { icon: Building2, tone: "blue" },
  MANAGER: { icon: ClipboardList, tone: "navy" },
  TENANT: { icon: UserRound, tone: "green" },
  SUPER_ADMIN: { icon: ShieldCheck, tone: "gray" },
};

/** Demo mode only: one tap per sample role. Button names start with the role label (e2e relies on it). */
export function DemoLogin() {
  return (
    <section aria-labelledby="demo-title" className="rounded-xl border border-warning/40 bg-warning-soft/60 p-3 sm:p-4">
      <h2 id="demo-title" className="px-1 text-[15px] font-semibold text-warning-strong">
        Vào bản demo · dữ liệu mẫu
      </h2>
      <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
        {DEMO_ROLES.map((role) => (
          <form key={role} action={enterDemoAction}>
            <input type="hidden" name="role" value={role} />
            <DemoRoleSubmit>
              <IconTile icon={LOOK[role].icon} tone={LOOK[role].tone} size="sm" />
              <span className="min-w-0 flex-1 text-[15px] font-semibold leading-tight">{DEMO_ROLE_INFO[role].label}</span>
            </DemoRoleSubmit>
          </form>
        ))}
      </div>
    </section>
  );
}
