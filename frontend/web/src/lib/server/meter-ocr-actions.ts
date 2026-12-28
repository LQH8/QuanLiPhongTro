"use server";

/**
 * Điện nước › Chụp đồng hồ: read the number from a meter photo with the configured AI vision model.
 *
 * - Who: `utility.record` AND `ai.use` (OWNER, MANAGER). STAFF still scan the sticker QR and type the number.
 * - What is read: only a photo the browser already uploaded to the private `meter-photos` bucket under
 *   {owner_id}/meter/{room_id}/{period}/{uuid}.{ext} (path checked here; storage RLS checks the owner again on download).
 * - Cost: one call = one AI use of the owner's plan quota (same meter as the assistant).
 * - Result: a SUGGESTION only. Nothing is written here; the owner confirms or corrects it and saves through
 *   recordUtilityReadingAction (source "ocr" + confidence + the photo path).
 * - Logs: metadata only (provider, tokens, outcome) — never the image or the number.
 */
import { z } from "zod";
import { fail, ok } from "@smarthost/api-client";
import { can, isMeterPhotoPath, METER_PHOTO_BUCKET, meterPhotoMime } from "@smarthost/shared";
import type { ActionResult } from "@smarthost/types";
import { getSessionUser } from "@/lib/auth/session";
import { getDataSource } from "@/lib/data";
import { isDemoMode } from "@/lib/env";
import { quotaExceededMessage, usageMeterFor } from "@/lib/ai/usage";
import { logger } from "@/lib/observability/logger";
import { RATE_LIMITS, rateLimitAll } from "@/lib/observability/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ocrAvailable, readMeter } from "@/lib/ocr/engine";
import { judgeReading, type MeterSuggestion } from "@/lib/ocr/reply";

const MAX_BYTES = 5 * 1024 * 1024;

const schema = z.object({
  roomId: z.uuid(),
  utilityType: z.enum(["electricity", "water"]),
  period: z.string().regex(/^\d{4}-\d{2}-01$/),
  photoPath: z.string().max(300),
  previousValue: z.number().nonnegative().finite(),
});

export type { MeterSuggestion };

export async function recognizeMeterAction(input: unknown): Promise<ActionResult<MeterSuggestion>> {
  try {
    return await recognize(input);
  } catch (err) {
    // database / storage / SDK threw: the dialog must get an answer, never a hung "Đang đọc"
    logger.warn("ocr.meter.failed", { error: err instanceof Error ? err.name : "unknown" });
    return fail("INTERNAL_ERROR", "Chưa đọc được số lúc này. Thử lại hoặc nhập tay.");
  }
}

async function recognize(input: unknown): Promise<ActionResult<MeterSuggestion>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!user.ownerId || !can(user.roles, "utility.record") || !can(user.roles, "ai.use")) {
    return fail("FORBIDDEN", "Đọc số tự động dành cho chủ trọ và quản lý. Bạn vẫn nhập chỉ số bằng tay được.");
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Dữ liệu chưa hợp lệ.");
  const d = parsed.data;
  if (!isMeterPhotoPath(d.photoPath, user.ownerId, d.roomId, d.period)) return fail("VALIDATION_ERROR", "Ảnh không thuộc phòng và kỳ này.");
  if (isDemoMode()) return fail("DEMO_READ_ONLY", "Bản demo không gọi AI — số gợi ý chỉ là mẫu.");
  if (!ocrAvailable()) return fail("NOT_CONFIGURED", "Đọc số tự động chưa được bật trên hệ thống. Nhập chỉ số bằng tay.");

  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  // the room must be visible to this caller (RLS: owner / assigned manager)
  const room = await (await getDataSource()).getRoom(user.ownerId, d.roomId);
  if (!room) return fail("NOT_FOUND", "Không tìm thấy phòng.");

  const rl = await rateLimitAll([[RATE_LIMITS.aiPerUser, user.id]]);
  if (!rl.allowed) return fail("RATE_LIMITED", "Bạn đọc số hơi nhiều. Đợi vài phút rồi thử lại.");
  const meter = usageMeterFor(supabase, user.ownerId);
  const quota = await meter.check();
  if (quota && !quota.allowed) return fail("PLAN_LIMIT_REACHED", quotaExceededMessage(quota));

  const file = await supabase.storage.from(METER_PHOTO_BUCKET).download(d.photoPath);
  if (file.error || !file.data) return fail("NOT_FOUND", "Không tải được ảnh vừa chụp. Chụp lại giúp mình.");
  if (file.data.size > MAX_BYTES) return fail("VALIDATION_ERROR", "Ảnh lớn hơn 5 MB.");
  const base64 = Buffer.from(await file.data.arrayBuffer()).toString("base64");

  const call = await readMeter({ base64, mime: meterPhotoMime(d.photoPath) }, { utilityType: d.utilityType, previousValue: d.previousValue });
  const answered = call.error === null;
  await meter.record({ rounds: 1, inputTokens: call.inputTokens, outputTokens: call.outputTokens, cacheReadTokens: 0, stopReason: call.error }, answered);
  logger.info("ocr.meter.read", { provider: call.provider, outcome: call.error ?? "ok", parsed: call.reply !== null, tokensIn: call.inputTokens });

  switch (call.error) {
    case null:
      return ok(judgeReading(call.reply, d.previousValue));
    case "rate_limited":
      return fail("RATE_LIMITED", "Dịch vụ AI đang quá tải. Thử lại sau ít phút hoặc nhập tay.");
    case "unsupported_image":
      return fail("VALIDATION_ERROR", "Định dạng ảnh này chưa đọc được. Chụp lại bằng camera (JPEG) hoặc nhập tay.");
    case "refused":
      return ok({ value: null, confidence: 0, needsReview: true, reason: "AI không đọc ảnh này. Nhập tay giúp mình." });
    case "disabled":
    case "not_configured":
      return fail("NOT_CONFIGURED", "Đọc số tự động chưa được bật trên hệ thống. Nhập chỉ số bằng tay.");
    default:
      return fail("INTERNAL_ERROR", "Chưa đọc được số lúc này. Thử lại hoặc nhập tay.");
  }
}
