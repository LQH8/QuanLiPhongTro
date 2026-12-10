import { createContext, useContext, useMemo, type ReactNode } from "react";
import { createDataSource } from "@smarthost/api-client";
import type { SmartHostDataSource } from "@smarthost/types";
import { isDemoMode } from "@/lib/env";
import { supabase } from "@/lib/supabase";

const DataSourceContext = createContext<SmartHostDataSource | null>(null);

/**
 * demo → in-memory sample data (only with EXPO_PUBLIC_DATA_MODE=demo)
 * supabase → RLS-scoped queries with the signed-in user's session
 * null → app not configured; screens show a configuration message.
 */
export function DataSourceProvider({ children }: { children: ReactNode }) {
  const ds = useMemo<SmartHostDataSource | null>(() => {
    if (isDemoMode) return createDataSource({ mode: "demo" });
    if (supabase) return createDataSource({ mode: "supabase", client: supabase });
    return null;
  }, []);
  return <DataSourceContext.Provider value={ds}>{children}</DataSourceContext.Provider>;
}

export function useDataSource(): SmartHostDataSource {
  const ds = useContext(DataSourceContext);
  if (!ds) throw new Error("Ứng dụng chưa được cấu hình máy chủ dữ liệu.");
  return ds;
}
