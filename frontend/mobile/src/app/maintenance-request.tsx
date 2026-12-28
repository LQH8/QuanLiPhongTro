import { zodResolver } from "@hookform/resolvers/zod";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Camera, Check, X } from "lucide-react-native";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { maintenanceRequestInputSchema, UPLOAD_LIMITS, type MaintenanceRequestInput } from "@smarthost/schemas";
import { MAINTENANCE_PRIORITY, MAX_MAINTENANCE_PHOTOS as MAX_PHOTOS } from "@smarthost/shared";
import { MAINTENANCE_PRIORITIES, type MaintenancePriority } from "@smarthost/types";
import {
  AppText,
  Button,
  ChoiceChips,
  EmptyState,
  haptics,
  IconTile,
  MAINTENANCE_CATEGORY_LOOK,
  MAINTENANCE_CATEGORY_ORDER,
  PressableScale,
  QueryView,
  Screen,
  SectionHeader,
  ShakeView,
  TextField,
  tileColors,
  useShake,
} from "@/components";
import { useTenantContracts } from "@/hooks/use-tenant";
import { useCreateMaintenanceRequest, type LocalPhoto } from "@/hooks/use-tenant-mutations";
import { useTheme } from "@/theme";

export default function MaintenanceRequestScreen() {
  const query = useTenantContracts();
  return (
    <Screen keyboard>
      <QueryView query={query} rows={2}>
        {(contracts) => {
          const rooms = contracts
            .filter((c) => c.status === "active" && !c.leftAt)
            .map((c) => ({ id: c.room_id, label: `Phòng ${c.roomCode}`, ownerId: c.owner_id }));
          return rooms.length ? <RequestForm rooms={rooms} /> : <EmptyState title="Chưa có phòng đang thuê" />;
        }}
      </QueryView>
    </Screen>
  );
}

interface RoomChoice {
  id: string;
  label: string;
  ownerId: string;
}

function RequestForm({ rooms }: { rooms: RoomChoice[] }) {
  const { colors, radius } = useTheme();
  const create = useCreateMaintenanceRequest();
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<MaintenanceRequestInput>({
    resolver: zodResolver(maintenanceRequestInputSchema),
    defaultValues: { roomId: rooms[0]?.id ?? "", title: "", description: "", category: "other", priority: "normal", photoPaths: [] },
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
      const ownerId = rooms.find((r) => r.id === values.roomId)?.ownerId;
      if (!ownerId) return;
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
      {rooms.length > 1 ? (
        <Controller
          control={control}
          name="roomId"
          render={({ field }) => <ChoiceChips label="Phòng nào?" items={rooms} value={field.value} onChange={field.onChange} />}
        />
      ) : (
        <AppText variant="body" tone="muted">
          {rooms[0]?.label}
        </AppText>
      )}

      <Controller
        control={control}
        name="category"
        render={({ field }) => (
          <View style={{ gap: 10 }}>
            <SectionHeader title="Hỏng gì?" />
            <View style={styles.grid} accessibilityRole="radiogroup">
              {MAINTENANCE_CATEGORY_ORDER.map((value) => {
                const c = MAINTENANCE_CATEGORY_LOOK[value];
                const t = tileColors(c.tone, colors);
                const selected = field.value === value;
                return (
                  <PressableScale
                    key={value}
                    accessibilityRole="radio"
                    accessibilityLabel={c.label}
                    accessibilityState={{ selected, checked: selected }}
                    haptic="light"
                    onPress={() => field.onChange(value)}
                    style={({ pressed }) => [
                      styles.tile,
                      {
                        borderRadius: radius.xl,
                        borderColor: selected ? t.solid : colors.border,
                        borderWidth: selected ? 2 : 1,
                        backgroundColor: pressed ? colors.surfacePressed : selected ? t.bg : colors.surface,
                      },
                    ]}>
                    <IconTile icon={c.icon} tone={c.tone} solid={selected} size={48} />
                    <AppText variant="bodyStrong" numberOfLines={1} style={{ color: selected ? t.fg : colors.text }}>
                      {c.label}
                    </AppText>
                    {selected ? (
                      <View style={[styles.check, { backgroundColor: t.solid }]}>
                        <Check size={14} strokeWidth={3} color={colors.surface} />
                      </View>
                    ) : null}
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
                { borderColor: colors.accent, borderRadius: radius.md, backgroundColor: pressed ? colors.surfacePressed : colors.brandSoft },
              ]}>
              <Camera size={26} strokeWidth={2} color={colors.brandStrong} />
              <AppText variant="bodyStrong" style={{ color: colors.brandStrong }}>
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
  tile: { width: "31%", flexGrow: 1, alignItems: "center", gap: 8, paddingVertical: 14, minHeight: 104 },
  check: { position: "absolute", top: 8, right: 8, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 16, minHeight: 44, justifyContent: "center", borderWidth: 1 },
  photos: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  photo: { width: 96, height: 96, overflow: "hidden" },
  add: { width: 96, height: 96, borderWidth: 1.5, borderStyle: "dashed", alignItems: "center", justifyContent: "center", gap: 4 },
  remove: { position: "absolute", top: 4, right: 4, width: 32, height: 32, alignItems: "center", justifyContent: "center" },
});
