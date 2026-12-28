import { ArrowUp, Sparkles } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText, IconTile, haptics, ThinkingDots } from "@/components";
import { askAssistant, type ChatTurn } from "@/lib/ai";
import { useTheme } from "@/theme";

interface Msg extends ChatTurn {
  id: number;
  failed?: boolean;
}

const SUGGESTIONS = [
  "Tháng này mình phải đóng bao nhiêu?",
  "Giải thích hóa đơn mới nhất",
  "Hạn đóng tiền là ngày nào?",
  "Trả tiền bằng QR thế nào?",
  "Giúp mình viết yêu cầu sửa vòi nước",
];

/** Tenant assistant: asks the web server, which reads only this renter's data (RLS) and never changes anything. */
export default function AssistantScreen() {
  const { colors, radius } = useTheme();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const abortRef = useRef<AbortController | null>(null);
  const nextId = useRef(1);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function ask(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    haptics.light();
    const userMsg: Msg = { id: nextId.current++, role: "user", content: q };
    const history = [...messages.filter((m) => !m.failed), userMsg].map(({ role, content }) => ({ role, content }));
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const res = await askAssistant(history, ctrl.signal);
    setMessages((m) => [
      ...m,
      res.ok ? { id: nextId.current++, role: "assistant", content: res.reply } : { id: nextId.current++, role: "assistant", content: res.message, failed: true },
    ]);
    setBusy(false);
    abortRef.current = null;
  }

  return (
    <SafeAreaView edges={["bottom", "left", "right"]} style={[styles.flex, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}>
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}>
          {messages.length === 0 ? (
            <View style={styles.empty}>
              <IconTile icon={Sparkles} tone="teal" solid size={72} />
              <AppText variant="heading" align="center">Hỏi Trợ lý Homi</AppText>
              <AppText variant="body" tone="muted" align="center">Về tiền phòng, hóa đơn, điện nước, sửa chữa.</AppText>
              <View style={styles.chips}>
                {SUGGESTIONS.map((s) => (
                  <Pressable
                    key={s}
                    accessibilityRole="button"
                    onPress={() => void ask(s)}
                    style={({ pressed }) => [
                      styles.chip,
                      { borderColor: colors.brandBright, backgroundColor: pressed ? colors.surfacePressed : colors.brandSoft, borderRadius: radius.lg },
                    ]}>
                    <Sparkles size={16} color={colors.brandStrong} strokeWidth={2} />
                    <AppText variant="body" style={{ flex: 1, color: colors.brandStrong }}>{s}</AppText>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            messages.map((m) =>
              m.role === "user" ? (
                <View key={m.id} style={[styles.bubble, styles.mine, { backgroundColor: colors.accent, borderRadius: radius.lg }]}>
                  <AppText variant="body" style={{ color: colors.primaryForeground }}>{m.content}</AppText>
                </View>
              ) : (
                <View
                  key={m.id}
                  accessibilityLiveRegion="polite"
                  style={[styles.bubble, styles.theirs, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg }]}>
                  <AppText variant="body" tone={m.failed ? "danger" : "default"} selectable>
                    {m.content.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#{1,6}\s+/gm, "").replace(/^\s*[-*]\s+/gm, "• ")}
                  </AppText>
                </View>
              ),
            )
          )}
          {busy ? (
            <View style={[styles.bubble, styles.theirs, styles.thinking, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg }]}>
              <ThinkingDots color={colors.brand} />
              <AppText variant="body" tone="muted">Homi đang xem dữ liệu của bạn…</AppText>
            </View>
          ) : null}
        </ScrollView>

        <View style={[styles.composer, { borderTopColor: colors.border, backgroundColor: colors.surface }]}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Nhập câu hỏi…"
            placeholderTextColor={colors.textMutedSubtle}
            multiline
            maxLength={2000}
            accessibilityLabel="Câu hỏi cho trợ lý"
            style={[styles.input, { color: colors.text, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.background }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Gửi câu hỏi"
            disabled={busy || !input.trim()}
            onPress={() => void ask(input)}
            style={[styles.send, { backgroundColor: colors.accent, opacity: busy || !input.trim() ? 0.4 : 1 }]}>
            <ArrowUp color={colors.primaryForeground} size={22} />
          </Pressable>
        </View>
        <AppText variant="caption" tone="muted" align="center" style={styles.note}>
          Trợ lý chỉ đọc dữ liệu của bạn, không tự thay đổi gì.
        </AppText>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: 16, gap: 12, flexGrow: 1 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 24 },
  chips: { alignSelf: "stretch", gap: 8, marginTop: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12, minHeight: 48 },
  bubble: { maxWidth: "88%", paddingHorizontal: 14, paddingVertical: 10 },
  mine: { alignSelf: "flex-end" },
  theirs: { alignSelf: "flex-start", borderWidth: StyleSheet.hairlineWidth },
  thinking: { flexDirection: "row", alignItems: "center", gap: 8 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 12, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 48, maxHeight: 140, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, fontSize: 16 },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  note: { paddingBottom: 6 },
});
