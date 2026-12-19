import { Info, TriangleAlert } from "lucide-react";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";

const DEMO_TEXT = {
  login: "Đăng nhập bằng tài khoản thật bị tắt trong bản demo.",
  register: "Đăng ký tài khoản mới bị tắt trong bản demo.",
  reset: "Đặt lại mật khẩu bị tắt trong bản demo.",
} as const;

/** Explains why real auth is unavailable (demo mode or missing Supabase env). `action` picks the wording per page. */
export function AuthConfigNotice({ action = "login" }: { action?: keyof typeof DEMO_TEXT }) {
  if (isDemoMode()) {
    return (
      <p className="flex items-start gap-2 rounded-xl bg-info-soft px-3.5 py-2.5 text-[14px] font-medium leading-snug text-info-strong ring-1 ring-inset ring-info/25">
        <Info className="mt-px size-4 shrink-0" aria-hidden />
        {DEMO_TEXT[action]}
      </p>
    );
  }
  if (!isSupabaseConfigured()) {
    return (
      <p role="alert" className="flex items-start gap-2 rounded-xl bg-danger-soft px-3.5 py-2.5 text-[14px] font-medium leading-snug text-danger-strong ring-1 ring-inset ring-danger/25">
        <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden />
        Hệ thống chưa kết nối Supabase Auth. Quản trị viên cần thiết lập NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
      </p>
    );
  }
  return null;
}
