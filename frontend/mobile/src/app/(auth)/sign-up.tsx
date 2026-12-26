import { zodResolver } from "@hookform/resolvers/zod";
import * as Linking from "expo-linking";
import { Link, router } from "expo-router";
import { Check } from "lucide-react-native";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, StyleSheet, View } from "react-native";
import { signUpSchema } from "@smarthost/schemas";
import { AppText, Button, Card, Screen, StateIllustration, TextField } from "@/components";
import { env, isDemoMode, isSupabaseConfigured } from "@/lib/env";
import { useAuth } from "@/providers/auth-provider";
import { useTheme } from "@/theme";

export default function SignUp() {
  const { signUp, signInDemo } = useAuth();
  const { colors, radius } = useTheme();
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { control, handleSubmit, formState } = useForm({
    resolver: zodResolver(signUpSchema),
    // Mobile app is tenant-first; owners register on the website.
    defaultValues: { fullName: "", email: "", phone: "", password: "", confirmPassword: "", accountType: "TENANT" as const },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const res = await signUp(values);
    if (!res.ok) return setFormError(res.error.message);
    if (res.data.needsEmailConfirmation) setDone(true);
  });

  if (done) {
    return (
      <Screen edges={["top", "left", "right", "bottom"]}>
        <Card style={{ marginTop: 40, alignItems: "center" }}>
          <StateIllustration mood="empty" />
          <AppText variant="heading">Kiểm tra email của bạn</AppText>
          <AppText variant="body" tone="muted">
            Bấm liên kết trong email rồi đăng nhập.
          </AppText>
          <Button title="Về đăng nhập" size="lg" onPress={() => router.replace("/sign-in")} />
        </Card>
      </Screen>
    );
  }

  const field = (name: "fullName" | "email" | "phone" | "password" | "confirmPassword", label: string, extra: Partial<React.ComponentProps<typeof TextField>> = {}) => (
    <Controller
      control={control}
      name={name}
      render={({ field: f }) => (
        <TextField label={label} value={f.value} onChangeText={f.onChange} onBlur={f.onBlur} error={formState.errors[name]?.message} {...extra} />
      )}
    />
  );

  return (
    <Screen edges={["top", "left", "right", "bottom"]} keyboard>
      <View style={styles.head}>
        <AppText variant="display" tone="primary">
          Tạo tài khoản
        </AppText>
        <AppText variant="body" tone="muted">
          Chủ trọ đăng ký trên website.
        </AppText>
      </View>
      {isDemoMode ? (
        <Card accent="amber">
          <AppText variant="heading">Bản demo</AppText>
          <AppText variant="body" tone="muted">
            Không tạo tài khoản thật. Dùng tài khoản mẫu.
          </AppText>
          <Button title="Dùng bản demo" size="lg" fullWidth onPress={() => void signInDemo()} />
        </Card>
      ) : null}
      {!isDemoMode && !isSupabaseConfigured ? (
        <Card>
          <AppText variant="body" tone="warning">
            Ứng dụng chưa được cấu hình máy chủ nên chưa thể đăng ký.
          </AppText>
        </Card>
      ) : null}
      {!isDemoMode ? (
        <View style={styles.form}>
          {field("fullName", "Họ và tên", { autoComplete: "name", placeholder: "Nguyễn Văn A" })}
          {field("email", "Email", { autoCapitalize: "none", keyboardType: "email-address", autoComplete: "email" })}
          {field("phone", "Số điện thoại", { keyboardType: "phone-pad", autoComplete: "tel", placeholder: "0912345678" })}
          {field("password", "Mật khẩu", { secureToggle: true, hint: "Tối thiểu 8 ký tự, gồm chữ và số", autoComplete: "new-password" })}
          {field("confirmPassword", "Nhập lại mật khẩu", { secureToggle: true, autoComplete: "new-password" })}
          <Controller
            control={control}
            name="acceptTerms"
            render={({ field: f }) => (
              <View style={{ gap: 4 }}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: f.value === true }}
                  accessibilityLabel="Đồng ý điều khoản sử dụng và chính sách bảo vệ dữ liệu cá nhân"
                  onPress={() => f.onChange(f.value === true ? undefined : true)}
                  style={({ pressed }) => [styles.check, { opacity: pressed ? 0.7 : 1 }]}>
                  <View style={[styles.box, { borderColor: f.value ? colors.primary : colors.rule, borderRadius: radius.sm, backgroundColor: f.value ? colors.primary : colors.surface }]}>
                    {f.value ? <Check size={14} strokeWidth={2.5} color={colors.primaryForeground} /> : null}
                  </View>
                  <AppText variant="body" style={{ flex: 1 }}>
                    Tôi đồng ý điều khoản và chính sách dữ liệu cá nhân.
                  </AppText>
                </Pressable>
                {env.webUrl ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 20 }}>
                    {([["/terms", "Xem điều khoản"], ["/privacy", "Xem chính sách dữ liệu"]] as const).map(([path, label]) => (
                      <Pressable
                        key={path}
                        accessibilityRole="link"
                        onPress={() => void Linking.openURL(`${env.webUrl.replace(/\/$/, "")}${path}`)}
                        style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
                        <AppText variant="body" style={{ textDecorationLine: "underline" }}>
                          {label}
                        </AppText>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                {formState.errors.acceptTerms ? (
                  <AppText variant="caption" tone="danger">
                    {formState.errors.acceptTerms.message}
                  </AppText>
                ) : null}
              </View>
            )}
          />
          {formError ? (
            <AppText variant="caption" tone="danger" accessibilityRole="alert">
              {formError}
            </AppText>
          ) : null}
          <Button title="Đăng ký" size="lg" loading={formState.isSubmitting} disabled={!isSupabaseConfigured} onPress={() => void onSubmit()} />
        </View>
      ) : null}
      <View style={styles.footer}>
        <AppText variant="body" tone="muted">
          Đã có tài khoản?
        </AppText>
        <Link href="/sign-in" asChild>
          <Pressable accessibilityRole="link" accessibilityLabel="Đăng nhập" hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, minHeight: 44, justifyContent: "center" })}>
            <AppText variant="bodyStrong" tone="link">
              Đăng nhập
            </AppText>
          </Pressable>
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: 6, marginTop: 16 },
  form: { gap: 14 },
  check: { flexDirection: "row", gap: 12, alignItems: "flex-start", minHeight: 44, paddingVertical: 4 },
  box: { width: 24, height: 24, borderWidth: 1.5, alignItems: "center", justifyContent: "center", marginTop: 1 },
  footer: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, marginTop: 8 },
});
