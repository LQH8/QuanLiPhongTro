import { z } from "zod";

/** Limits for one assistant request (web + mobile). History is plain text; the server re-validates everything. */
export const AI_CHAT_LIMITS = { maxTurns: 20, maxChars: 2_000 } as const;

const turn = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(AI_CHAT_LIMITS.maxChars).transform((s) => s.normalize("NFC")),
});

export const aiChatRequestSchema = z
  .object({
    messages: z.array(turn).min(1).max(AI_CHAT_LIMITS.maxTurns),
    /** Which assistant the client shows. The server still decides from the session what is allowed. */
    audience: z.enum(["owner", "tenant"]).optional(),
  })
  .strict()
  .refine((v) => v.messages[v.messages.length - 1]!.role === "user", { message: "Tin nhắn cuối phải là câu hỏi.", path: ["messages"] });

export type AiChatRequest = z.infer<typeof aiChatRequestSchema>;
