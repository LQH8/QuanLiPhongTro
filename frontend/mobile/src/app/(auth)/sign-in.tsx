import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, StyleSheet, View } from "react-native";
import { signInSchema, type SignInInput } from "@smarthost/schemas";
import { AppText, Button, Card, haptics, LogoMark, Screen, TextField } from "@/components";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";
import { useAuth } from "@/providers/auth-provider";

export default function SignIn() {
  const { signIn, signInDemo } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const res = await signIn(values);
    if (!res.ok) {
      haptics.warning();
      setFormError(res.error.message);
    }
    // On success the auth listener switches the navigator to the protected screens.
  });

  return (
    <Screen edges={["top", "left", "right", "bottom"]} keyboard>
      <View style={styles.brand}>
        <View style={styles.wordmark}>
          <LogoMark variant="draw" size={56} />
          <AppText variant="title" tone="primary">
            Homi
          </AppText>
        </View>
        <AppText variant="display" tone="primary">
          Đăng nhập
        </AppText>
      </View>

      {isDemoMode ? (
        <Card>
          <AppText variant="heading">Bản demo</AppText>
          <AppText variant="body" tone="muted">
            Xem thử với dữ liệu mẫu.
          </AppText>
          <Button title="Dùng bản demo" size="lg" fullWidth haptic="medium" onPress={() => void signInDemo()} />
        </Card>
      ) : !isSupabaseConfigured ? (
        <Card>
          <AppText variant="bodyStrong" tone="warning">
            Chưa cấu hình máy chủ
          </AppText>
          <AppText variant="caption" tone="muted">
            Cần EXPO_PUBLIC_SUPABASE_URL và EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY trong .env.
          </AppText>
        </Card>
      ) : null}

      {!isDemoMode ? (
        <View style={styles.form}>
          <Controller
            control={control}
            name="email"
            render={({ field }) => (
              <TextField
                label="Email"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                placeholder="ban@example.com"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={formState.errors.email?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="password"
            render={({ field }) => (
              <TextField
                label="Mật khẩu"
                secureToggle
                autoComplete="password"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={formState.errors.password?.message}
              />
            )}
          />
          {formError ? (
            <AppText variant="caption" tone="danger" accessibilityRole="alert">
              {formError}
            </AppText>
          ) : null}
          <Button
            title="Đăng nhập"
            size="lg"
            haptic="medium"
            loading={formState.isSubmitting}
            disabled={!isSupabaseConfigured}
            onPress={() => void onSubmit()}
          />
        </View>
      ) : null}

      <View style={styles.footer}>
        <AppText variant="body" tone="muted">
          Chưa có tài khoản?
        </AppText>
        <Link href="/sign-up" asChild>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Đăng ký tài khoản"
            hitSlop={8}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, minHeight: 44, justifyContent: "center" })}>
            <AppText variant="bodyStrong" tone="link">
              Đăng ký
            </AppText>
          </Pressable>
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { gap: 8, marginTop: 32, marginBottom: 12 },
  wordmark: { flexDirection: "row", alignItems: "center", gap: 12 },
  form: { gap: 14 },
  footer: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, marginTop: 8 },
});
