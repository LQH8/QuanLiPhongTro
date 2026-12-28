import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { DEMO_IDS } from "@smarthost/api-client";
import type { SignInInput, SignUpInput } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";
import { forgetPushOnSignOut } from "@/lib/push";
import { STORAGE_KEYS } from "@/lib/storage-keys";
import { supabase } from "@/lib/supabase";

export interface AuthUser {
  id: string;
  email: string | null;
  fullName: string;
  phone: string | null;
}

type Status = "loading" | "signedOut" | "signedIn";

interface AuthContextValue {
  status: Status;
  user: AuthUser | null;
  signIn: (input: SignInInput) => Promise<ActionResult>;
  signUp: (input: SignUpInput) => Promise<ActionResult<{ needsEmailConfirmation: boolean }>>;
  signInDemo: () => Promise<void>;
  signOut: () => Promise<void>;
}

const DEMO_USER: AuthUser = {
  id: DEMO_IDS.tenantUser,
  email: "nguoithue.demo@homi.example",
  fullName: "Trần Thu Hà",
  phone: "0987000201",
};

const AuthContext = createContext<AuthContextValue | null>(null);

function fromSession(session: Session | null): AuthUser | null {
  if (!session) return null;
  const meta = session.user.user_metadata as { full_name?: string; phone?: string } | undefined;
  return {
    id: session.user.id,
    email: session.user.email ?? null,
    fullName: meta?.full_name ?? session.user.email ?? "Người dùng",
    phone: meta?.phone ?? session.user.phone ?? null,
  };
}

const notConfigured = { ok: false as const, error: { code: "NOT_CONFIGURED" as const, message: "Ứng dụng chưa được cấu hình máy chủ (EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY)." } };

/** Map Supabase auth errors to Vietnamese messages without leaking internals. */
function authError(message: string): ActionResult<never> {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return { ok: false, error: { code: "UNAUTHENTICATED", message: "Email hoặc mật khẩu không đúng." } };
  if (m.includes("email not confirmed")) return { ok: false, error: { code: "UNAUTHENTICATED", message: "Email chưa được xác nhận. Kiểm tra hộp thư của bạn." } };
  if (m.includes("already registered")) return { ok: false, error: { code: "CONFLICT", message: "Email này đã được đăng ký." } };
  if (m.includes("rate limit")) return { ok: false, error: { code: "RATE_LIMITED", message: "Bạn thao tác quá nhanh, vui lòng thử lại sau." } };
  return { ok: false, error: { code: "EXTERNAL_SERVICE_ERROR", message: "Không kết nối được máy chủ. Vui lòng thử lại." } };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Without demo mode or a Supabase client there is nothing to wait for: start signed out
  // (decided at init instead of a synchronous setState inside the effect).
  const [status, setStatus] = useState<Status>(() => (!isDemoMode && !supabase ? "signedOut" : "loading"));
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (isDemoMode) {
      AsyncStorage.getItem(STORAGE_KEYS.demoSession)
        .then((v) => {
          if (cancelled) return;
          setUser(v ? DEMO_USER : null);
          setStatus(v ? "signedIn" : "signedOut");
        })
        .catch(() => !cancelled && setStatus("signedOut"));
      return () => {
        cancelled = true;
      };
    }
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      const u = fromSession(data.session);
      setUser(u);
      setStatus(u ? "signedIn" : "signedOut");
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = fromSession(session);
      setUser(u);
      setStatus(u ? "signedIn" : "signedOut");
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (input: SignInInput): Promise<ActionResult> => {
    if (!supabase || !isSupabaseConfigured) return notConfigured;
    const { error } = await supabase.auth.signInWithPassword({ email: input.email, password: input.password });
    return error ? authError(error.message) : { ok: true, data: undefined };
  }, []);

  const signUp = useCallback(async (input: SignUpInput): Promise<ActionResult<{ needsEmailConfirmation: boolean }>> => {
    if (!supabase || !isSupabaseConfigured) return notConfigured;
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      // Role assignment happens server-side (DB trigger) — account_type is only a request.
      options: { data: { full_name: input.fullName, phone: input.phone, account_type: input.accountType } },
    });
    if (error) return authError(error.message);
    return { ok: true, data: { needsEmailConfirmation: !data.session } };
  }, []);

  const signInDemo = useCallback(async () => {
    if (!isDemoMode) return;
    await AsyncStorage.setItem(STORAGE_KEYS.demoSession, "tenant");
    setUser(DEMO_USER);
    setStatus("signedIn");
  }, []);

  const signOut = useCallback(async () => {
    if (isDemoMode) await AsyncStorage.removeItem(STORAGE_KEYS.demoSession);
    else if (supabase) {
      await forgetPushOnSignOut();
      await supabase.auth.signOut();
    }
    setUser(null);
    setStatus("signedOut");
  }, []);

  const value = useMemo(() => ({ status, user, signIn, signUp, signInDemo, signOut }), [status, user, signIn, signUp, signInDemo, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
