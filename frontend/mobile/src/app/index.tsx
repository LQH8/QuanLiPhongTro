import AsyncStorage from "@react-native-async-storage/async-storage";
import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { LogoMark } from "@/components";
import { STORAGE_KEYS } from "@/lib/storage-keys";
import { useAuth } from "@/providers/auth-provider";
import { useTheme } from "@/theme";

/** Entry gate: onboarding → sign-in → tabs. */
export default function Index() {
  const { status } = useAuth();
  const { colors } = useTheme();
  const [onboarded, setOnboarded] = useState<boolean | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEYS.onboardingDone)
      .then((v) => setOnboarded(v === "1"))
      .catch(() => setOnboarded(true));
  }, []);

  if (onboarded === null || status === "loading") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <LogoMark variant="draw" size={64} accessibilityLabel="Homi, đang tải" />
      </View>
    );
  }
  if (!onboarded) return <Redirect href="/onboarding" />;
  if (status === "signedOut") return <Redirect href="/sign-in" />;
  return <Redirect href="/home" />;
}
