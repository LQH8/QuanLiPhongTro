import { isDemoMode, isSupabaseConfigured } from "@/lib/env";

/** Explains why real auth is unavailable (demo mode or missing Supabase env). */
export function AuthConfigNotice() {
  if (isDemoMode()) {
    return <p className="rounded-md bg-surface-muted px-3 py-2 text-xs text-muted-foreground-subtle">Đăng nhập bằng tài khoản thật bị tắt trong bản demo.</p>;
  }
  if (!isSupabaseConfigured()) {
    return (
      <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-xs text-danger-strong">
        Hệ thống chưa kết nối Supabase Auth. Quản trị viên cần thiết lập NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
      </p>
    );
  }
  return null;
}
