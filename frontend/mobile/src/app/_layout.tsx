import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { BrandSplash, MotionPreferenceProvider } from "@/components";
import { usePushNotifications } from "@/hooks/use-push";
import { AppProviders } from "@/providers/app-providers";
import { useAuth } from "@/providers/auth-provider";
import { fontFiles, fonts, useTheme } from "@/theme";

// Keep the native splash visible until fonts are ready.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Font files are defined in src/theme/fonts.ts (single place to swap the brand font).
  const [loaded, error] = useFonts(fontFiles);
  const { scheme } = useTheme();

  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync();
  }, [loaded, error]);

  // If fonts fail to load we still render (system font fallback) rather than block the app.
  if (!loaded && !error) return null;

  return (
    <SafeAreaProvider>
      <MotionPreferenceProvider>
        <AppProviders>
          <StatusBar style={scheme === "dark" ? "light" : "dark"} />
          <RootNavigator />
        </AppProviders>
      </MotionPreferenceProvider>
    </SafeAreaProvider>
  );
}

function RootNavigator() {
  const { scheme, colors } = useTheme();
  const { status } = useAuth();
  const signedIn = status === "signedIn";
  const segments = useSegments();
  const router = useRouter();

  // Move the user when the session changes (sign-in, demo sign-in, sign-out, expired token).
  // Runs after the render that updated the Protected guards, so the target route is allowed.
  useEffect(() => {
    if (status === "loading") return;
    const inAuthGroup = segments[0] === "(auth)";
    if (signedIn && inAuthGroup) router.replace("/home");
  }, [status, signedIn, segments, router]);
  usePushNotifications();
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, primary: colors.accent, background: colors.background, card: colors.surface, text: colors.text, border: colors.border },
  };
  // Wait for the stored session before evaluating route guards, so a cold-start deep link
  // (e.g. /invoice/<id> from a notification) is not redirected to sign-in and lost.
  if (status === "loading") {
    return <BrandSplash />;
  }

  return (
    <ThemeProvider value={navTheme}>
      <Stack
        screenOptions={{
          headerTitleStyle: { fontFamily: fonts.bold, fontSize: 17 },
          headerBackButtonDisplayMode: "minimal",
          // native hairline under the bar = the plate rule (no custom chrome on the system navigation bar)
          headerShadowVisible: true,
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.primary,
          contentStyle: { backgroundColor: colors.background },
        }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, animation: "fade" }} />
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>
        {/* Everything below requires a session; RLS still enforces access server-side. */}
        <Stack.Protected guard={signedIn} redirectTo="/sign-in">
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="room" options={{ title: "Phòng đang thuê" }} />
          <Stack.Screen name="contract" options={{ title: "Hợp đồng thuê" }} />
          <Stack.Screen name="contract-document" options={{ title: "Văn bản hợp đồng" }} />
          <Stack.Screen name="contract-request" options={({ route }) => ({ title: (route.params as { type?: string } | undefined)?.type === "move_out" ? "Báo chuyển đi" : "Yêu cầu gia hạn", presentation: "modal" })} />
          <Stack.Screen name="rate-repair" options={{ title: "Đánh giá sửa chữa", presentation: "modal" }} />
          <Stack.Screen name="invoice/[id]" options={{ title: "Chi tiết hóa đơn" }} />
          <Stack.Screen name="pay/[id]" options={{ title: "Thanh toán" }} />
          <Stack.Screen name="transactions" options={{ title: "Lịch sử giao dịch" }} />
          <Stack.Screen name="utilities" options={{ title: "Điện nước" }} />
          <Stack.Screen name="notifications" options={{ title: "Thông báo" }} />
          <Stack.Screen name="invitations" options={{ title: "Lời mời" }} />
          <Stack.Screen name="profile" options={{ title: "Hồ sơ cá nhân" }} />
          <Stack.Screen name="assistant" options={{ title: "Trợ lý Homi" }} />
          <Stack.Screen name="maintenance-request" options={{ title: "Yêu cầu sửa chữa", presentation: "modal" }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
