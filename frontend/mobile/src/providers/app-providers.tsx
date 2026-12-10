import { QueryClient, QueryClientProvider, focusManager, onlineManager } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { AuthProvider } from "./auth-provider";
import { DataSourceProvider } from "./data-provider";

export function AppProviders({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
      }),
  );

  // Refetch on app foreground (React Native has no window focus events).
  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = AppState.addEventListener("change", (s) => focusManager.setFocused(s === "active"));
    onlineManager.setOnline(true);
    return () => sub.remove();
  }, []);

  return (
    <QueryClientProvider client={client}>
      <DataSourceProvider>
        <AuthProvider>{children}</AuthProvider>
      </DataSourceProvider>
    </QueryClientProvider>
  );
}
