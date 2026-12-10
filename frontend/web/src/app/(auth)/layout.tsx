import { Logo } from "@/components/layout/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center bg-background px-4 py-8 sm:py-12">
      {/* layout persists across login ⇄ register ⇄ forgot-password, so the mark draws once per visit */}
      <Logo className="mb-6" variant="draw" />
      <main id="main" className="w-full max-w-[30rem] rounded-2xl border border-border bg-surface px-5 py-7 shadow-card sm:px-8 sm:py-8">
        {children}
      </main>
    </div>
  );
}
