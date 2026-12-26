import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { AppText, Button, EmptyState, MAINTENANCE_CATEGORY_LOOK, IconTile, haptics, QueryView, RatingInput, Screen, TextField, type Rating } from "@/components";
import { useTenantMaintenance } from "@/hooks/use-tenant";
import { useRateRepair } from "@/hooks/use-tenant-extras";

/** One rating per finished repair, by the renter who asked for it (the database enforces both). */
export default function RateRepair() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const query = useTenantMaintenance();
  const [rating, setRating] = useState<Rating | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const send = useRateRepair();
  const submit = async () => {
    if (!id || !rating) return;
    setError(null);
    const r = await send.mutateAsync({ requestId: id, rating, comment: comment.trim() }).catch(() => null);
    if (!r?.ok) return setError(r?.error.message ?? "Chưa gửi được. Kiểm tra kết nối mạng rồi thử lại.");
    haptics.success();
    router.back();
  };
  return (
    <Screen footer={<Button title="Gửi đánh giá" size="lg" haptic="medium" disabled={!rating} loading={send.isPending} onPress={() => void submit()} />}>
      <QueryView query={query} rows={2}>
        {(items) => {
          const m = items.find((x) => x.id === id);
          if (!m) return <EmptyState title="Không tìm thấy yêu cầu" description="Quay lại mục Sửa chữa rồi chọn lại." />;
          const look = MAINTENANCE_CATEGORY_LOOK[m.category] ?? MAINTENANCE_CATEGORY_LOOK.other;
          return (
            <View style={{ gap: 24 }}>
              <View style={{ alignItems: "center", gap: 12, paddingTop: 8 }}>
                <IconTile icon={look.icon} tone={look.tone} size={64} />
                <AppText variant="title" align="center">
                  {m.title}
                </AppText>
                {m.assigneeName ? (
                  <AppText variant="body" tone="muted" align="center">
                    Người sửa: {m.assigneeName}
                  </AppText>
                ) : null}
              </View>
              <RatingInput value={rating} onChange={setRating} />
              <TextField label="Nhận xét (không bắt buộc)" multiline maxLength={500} value={comment} onChangeText={setComment} placeholder="VD: Thợ đến đúng giờ, sửa gọn gàng." />
              {error ? (
                <AppText variant="body" tone="danger" accessibilityRole="alert">
                  {error}
                </AppText>
              ) : null}
            </View>
          );
        }}
      </QueryView>
    </Screen>
  );
}
