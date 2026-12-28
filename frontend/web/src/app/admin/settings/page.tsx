import { CheckCircle2, Settings, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { Badge } from "@/components/ui/badge";
import { IconTile } from "@/components/ui/icon-tile";
import { AdminTitle } from "@/components/admin/admin-ui";
import { adminContext } from "@/lib/page";
import { aiKeyName, isAiConfigured, serverEnv, isSupabaseConfigured } from "@/lib/env";

export const metadata = { title: "Cấu hình nền tảng" };

export default async function AdminSettingsPage() {
  await adminContext();
  const env = serverEnv();
  // Only booleans are shown — secret values never leave the server.
  const checks: Array<[string, boolean, string]> = [
    ["Chế độ dữ liệu", env.DATA_MODE === "supabase", env.DATA_MODE === "demo" ? "Dữ liệu mẫu (demo)" : "Supabase"],
    ["Supabase (URL + publishable key)", isSupabaseConfigured(env), "NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"],
    ["Supabase secret key (webhook, cron)", Boolean(env.SUPABASE_SECRET_KEY), "SUPABASE_SECRET_KEY"],
    ["Webhook SePay", Boolean(env.SEPAY_WEBHOOK_API_KEY), "SEPAY_WEBHOOK_API_KEY"],
    ["Cron secret", Boolean(env.CRON_SECRET), "CRON_SECRET"],
    ["Khóa mã hóa CCCD", Boolean(env.ID_NUMBER_HMAC_KEY), "ID_NUMBER_HMAC_KEY"],
    ["Trợ lý AI", isAiConfigured(env), aiKeyName(env)],
  ];
  const ready = checks.filter(([, ok]) => ok).length;
  return (
    <>
      <AdminTitle title="Cấu hình nền tảng" icon={Settings} tone="navy" sub={`${ready}/${checks.length} mục đã cấu hình · chỉ xem`} />
      <Card className="mb-5 p-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-display text-lg font-bold text-primary">Mức sẵn sàng vận hành</p>
          <p className="font-display text-[22px] font-extrabold tabular-nums">
            {ready}/{checks.length}
          </p>
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
          <div className={ready === checks.length ? "h-full rounded-full bg-success" : "h-full rounded-full bg-warning"} style={{ width: `${Math.round((ready / checks.length) * 100)}%` }} />
        </div>
        <p className="mt-2 text-[14px] text-muted-foreground-subtle">Giá trị bí mật không bao giờ hiển thị ở đây — chỉ cho biết đã cấu hình hay chưa.</p>
      </Card>
      <Card>
        <Stagger as="ul" className="divide-y divide-border">
          {checks.map(([label, ok, detail]) => (
            <li key={label} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
              <IconTile icon={ok ? CheckCircle2 : XCircle} tone={ok ? "green" : "amber"} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{label}</span>
                <span className="hidden text-[13px] text-muted-foreground sm:block">{detail}</span>
              </span>
              <Badge tone={ok ? "success" : "warning"}>{ok ? "Đã cấu hình" : "Chưa cấu hình"}</Badge>
            </li>
          ))}
        </Stagger>
      </Card>
    </>
  );
}
