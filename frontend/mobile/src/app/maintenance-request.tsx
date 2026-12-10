import { zodResolver } from "@hookform/resolvers/zod";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { router } from "expo-router";
import { AirVent, Armchair, Camera, Droplets, Ellipsis, Wifi, X, Zap } from "lucide-react-native";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { maintenanceRequestInputSchema, UPLOAD_LIMITS, type MaintenanceRequestInput } from "@smarthost/schemas";
import { MAINTENANCE_PRIORITY } from "@smarthost/shared";
import { MAINTENANCE_PRIORITIES, type MaintenanceCategory, type MaintenancePriority } from "@smarthost/types";
import {
  AppText,
  Button,
  EmptyState,
  haptics,
  IconTile,
  PressableScale,
  QueryView,
  Screen,
  SectionHeader,
  ShakeView,
  TextField,
  useShake,
  type TileTone,
} from "@/components";
import { useTenantHome } from "@/hooks/use-tenant";
import { useCreateMaintenanceRequest, type LocalPhoto } from "@/hooks/use-tenant-mutations";
import { useTheme } from "@/theme";

const MAX_PHOTOS = 3;

/** Tiles in the words tenants use; each maps to an existing category value. */
const CATEGORY_TILES: Array<{ value: MaintenanceCategory; label: string; icon: typeof Zap; tone: TileTone }> = [
  { value: "electric", label: "Điện", icon: Zap, tone: "amber" },
  { value: "plumbing", label: "Nước", icon: Droplets, tone: "blue" },
  { value: "appliance", label: "Thiết bị", icon: AirVent, tone: "blue" },
  { value: "furniture", label: "Nội thất", icon: Armchair, tone: "navy" },
  { value: "internet", label: "Wi-Fi", icon: Wifi, tone: "green" },
  { value: "other", label: "Khác", icon: Ellipsis, tone: "gray" },
];

export default function MaintenanceRequestScreen() {
  const home = useTenantHome();
  return (
    <Screen keyboard>
      <QueryView query={home} rows={2}>
        {(h) =>
          h?.room ? <RequestForm roomId={h.room.id} roomCode={h.room.code} ownerId={h.room.owner_id} /> : <EmptyState title="Chưa có phòng đang thuê" />
        }
      </QueryView>
    </Screen>
  );
}

function RequestForm({ roomId, roomCode, ownerId }: { roomId: string; roomCode: string; ownerId: string }) {
  const { colors, radius } = useTheme();
  const create = useCreateMaintenanceRequest();
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<MaintenanceRequestInput>({
    resolver: zodResolver(maintenanceRequestInputSchema),
    defaultValues: { roomId, title: "", description: "", category: "other", priority: "normal", photoPaths: [] },
  });
  // error feedback: the message is always shown; the field shakes once and a warning haptic fires
  const titleShake = useShake();
  const descriptionShake = useShake();
  const errorShake = useShake();

  const pickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Cần quyền truy cập ảnh", "Cho phép Homi mở thư viện ảnh.");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.7,
      allowsMultipleSelection: true,
      selectionLimit: MAX_PHOTOS - photos.length,
    });
    if (res.canceled) return;
    const accepted: LocalPhoto[] = [];
    for (const a of res.assets) {
      const mime = a.mimeType ?? "image/jpeg";
      if (!UPLOAD_LIMITS.imageMimeTypes.includes(mime as (typeof UPLOAD_LIMITS.imageMimeTypes)[number])) continue;
      if (a.fileSize && a.fileSize > UPLOAD_LIMITS.maxBytes) {
        Alert.alert("Ảnh quá lớn", "Mỗi ảnh tối đa 5 MB.");
        continue;
      }
      accepted.push({ uri: a.uri, mimeType: mime });
    }
    setPhotos((p) => [...p, ...accepted].slice(0, MAX_PHOTOS));
  };

  const onSubmit = handleSubmit(
    async (values) => {
      setFormError(null);
      const res = await create.mutateAsync({ input: values, ownerId, photos });
      if (!res.ok) {
        haptics.warning();
        setFormError(res.error.message);
        errorShake.shake();
        return;
      }
      Alert.alert("Đã gửi yêu cầu", "Chủ nhà sẽ cập nhật tiến độ.");
      router.back();
    },
    (errors) => {
      haptics.warning();
      if (errors.title) titleShake.shake();
      if (errors.description) descriptionShake.shake();
    },
  );

  return (
    <View style={styles.form}>
      <AppText variant="body" tone="muted">
        Phòng {roomCode}
      </AppText>

      <Controller
        control={control}
        name="category"
        render={({ field }) => (
          <View style={{ gap: 10 }}>
            <SectionHeader title="Hỏng gì?" />
            <View style={styles.grid} accessibilityRole="radiogroup">
              {CATEGORY_TILES.map((c) => {
                const selected = field.value === c.value;
                return (
                  <PressableScale
                    key={c.value}
                    accessibilityRole="radio"
                    accessibilityLabel={c.label}
                    accessibilityState={{ selected, checked: selected }}
                    haptic="light"
                    onPress={() => field.onChange(c.value)}
                    style={({ pressed }) => [
                      styles.tile,
                      {
                        borderRadius: radius.lg,
                        borderColor: selected ? colors.accent : colors.border,
                        borderWidth: selected ? 2 : 1,
                        backgroundColor: selected ? colors.infoSoft : pressed ? colors.surfacePressed : colors.surface,
                      },
                    ]}>
                    <IconTile icon={c.icon} tone={c.tone} size={44} />
                    <AppText variant="bodyStrong" numberOfLines={1} style={selected ? { color: colors.infoStrong } : undefined}>
                      {c.label}
                    </AppText>
                  </PressableScale>
                );
              })}
            </View>
          </View>
        )}
      />

      <Controller
        control={control}
        name="title"
        render={({ field }) => (
          <ShakeView animatedStyle={titleShake.style}>
            <TextField
              label="Tiêu đề"
              placeholder="VD: Điều hòa không mát"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={formState.errors.title?.message}
            />
          </ShakeView>
        )}
      />
      <Controller
        control={control}
        name="description"
        render={({ field }) => (
          <ShakeView animatedStyle={descriptionShake.style}>
            <TextField
              label="Mô tả"
              placeholder="Hỏng từ lúc nào, ở đâu…"
              multiline
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={formState.errors.description?.message}
            />
          </ShakeView>
        )}
      />

      <Controller
        control={control}
        name="priority"
        render={({ field }) => (
          <View style={{ gap: 8 }}>
            <AppText variant="label" tone="muted">
              Mức độ
            </AppText>
            <View style={styles.chips} accessibilityRole="radiogroup">
              {MAINTENANCE_PRIORITIES.map((p: MaintenancePriority) => {
                const selected = (field.value ?? "normal") === p;
                return (
                  <Pressable
                    key={p}
                    accessibilityRole="radio"
                    accessibilityLabel={MAINTENANCE_PRIORITY[p].label}
                    accessibilityState={{ selected, checked: selected }}
                    onPress={() => field.onChange(p)}
                    style={({ pressed }) => [
                      styles.chip,
                      {
                        borderRadius: radius.full,
                        borderColor: selected ? colors.accent : colors.border,
                        backgroundColor: selected ? colors.accent : pressed ? colors.surfacePressed : colors.surface,
                      },
                    ]}>
                    <AppText variant={selected ? "bodyStrong" : "body"} style={{ color: selected ? colors.accentForeground : colors.text }}>
                      {MAINTENANCE_PRIORITY[p].label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      />

      <View style={{ gap: 8 }}>
        <AppText variant="label" tone="muted">
          Ảnh ({photos.length}/{MAX_PHOTOS})
        </AppText>
        <View style={styles.photos}>
          {photos.map((p) => (
            <View key={p.uri} style={[styles.photo, { borderRadius: radius.md, backgroundColor: colors.surfaceMuted }]}>
              <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Xóa ảnh"
                hitSlop={10}
                onPress={() => setPhotos((list) => list.filter((x) => x.uri !== p.uri))}
                style={({ pressed }) => [styles.remove, { backgroundColor: colors.surface, borderRadius: radius.full, opacity: pressed ? 0.6 : 1 }]}>
                <X size={16} strokeWidth={2} color={colors.text} />
              </Pressable>
            </View>
          ))}
          {photos.length < MAX_PHOTOS ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Thêm ảnh"
              onPress={() => void pickPhoto()}
              style={({ pressed }) => [
                styles.add,
                { borderColor: colors.accent, borderRadius: radius.md, backgroundColor: pressed ? colors.surfacePressed : colors.infoSoft },
              ]}>
              <Camera size={26} strokeWidth={2} color={colors.infoStrong} />
              <AppText variant="bodyStrong" style={{ color: colors.infoStrong }}>
                Thêm ảnh
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </View>

      {formError ? (
        <ShakeView animatedStyle={errorShake.style}>
          <AppText variant="body" tone="danger" accessibilityRole="alert">
            {formError}
          </AppText>
        </ShakeView>
      ) : null}
      <Button
        title="Gửi yêu cầu"
        size="lg"
        fullWidth
        haptic="medium"
        loading={formState.isSubmitting}
        onPress={() => void onSubmit()}
        style={{ marginTop: 8 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 18 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: "31%", flexGrow: 1, alignItems: "center", gap: 8, paddingVertical: 14, minHeight: 96 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 16, minHeight: 44, justifyContent: "center", borderWidth: 1 },
  photos: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  photo: { width: 96, height: 96, overflow: "hidden" },
  add: { width: 96, height: 96, borderWidth: 1.5, borderStyle: "dashed", alignItems: "center", justifyContent: "center", gap: 4 },
  remove: { position: "absolute", top: 4, right: 4, width: 32, height: 32, alignItems: "center", justifyContent: "center" },
});
