import { AI_CHAT_LIMITS } from "@smarthost/schemas";
import { env, isDemoMode } from "@/lib/env";
import { supabase } from "@/lib/supabase";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/**
 * Ask the Homi assistant. The model runs ONLY on the web server (the API key never ships in the app);
 * the app sends the conversation and its Supabase access token, and gets one text reply back.
 */
export async function askAssistant(history: ChatTurn[], signal?: AbortSignal): Promise<{ ok: true; reply: string } | { ok: false; message: string }> {
  if (!env.webUrl) return { ok: false, message: "Ứng dụng chưa được cấu hình địa chỉ máy chủ (EXPO_PUBLIC_WEB_URL)." };

  const messages = history.slice(-AI_CHAT_LIMITS.maxTurns).map((t) => ({ role: t.role, content: t.content.slice(0, AI_CHAT_LIMITS.maxChars) }));
  while (messages.length && messages[0]!.role !== "user") messages.shift();

  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json", "x-homi-client": "mobile" };
  if (!isDemoMode && supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`;
  }

  try {
    const res = await fetch(`${env.webUrl.replace(/\/$/, "")}/api/ai/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({ messages, audience: "tenant" }),
      signal,
    });
    const body = (await res.json().catch(() => null)) as { reply?: string; error?: { message?: string } } | null;
    if (!res.ok || typeof body?.reply !== "string") {
      return { ok: false, message: body?.error?.message ?? "Trợ lý tạm thời không phản hồi. Bạn thử lại sau nhé." };
    }
    return { ok: true, reply: body.reply };
  } catch {
    if (signal?.aborted) return { ok: false, message: "Đã dừng." };
    return { ok: false, message: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại." };
  }
}
