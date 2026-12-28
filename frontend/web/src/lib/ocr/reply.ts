/**
 * Meter OCR reply contract (pure — no provider code). The model must answer one JSON object; anything else is
 * treated as "no suggestion". The result is only ever a SUGGESTION: the owner confirms or corrects it before saving.
 */
import { z } from "zod";

export const OCR_MIN_CONFIDENCE = 0.8;

export const ocrReplySchema = z.object({
  value: z.number().nonnegative().nullable(),
  confidence: z.number().min(0).max(1),
  unreadable: z.boolean(),
  notes: z.string().max(300).nullable().optional(),
});
export type OcrReply = z.infer<typeof ocrReplySchema>;

/** The first JSON object in the model's text (tolerates a ```json fence or a sentence around it). */
export function parseOcrReply(text: string): OcrReply | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = ocrReplySchema.safeParse(JSON.parse(text.slice(start, end + 1)));
    return parsed.success ? { ...parsed.data, notes: parsed.data.notes ?? null } : null;
  } catch {
    return null;
  }
}

export interface MeterSuggestion {
  /** suggested reading, null = type it by hand */
  value: number | null;
  confidence: number;
  /** show the warning and do not pre-trust the number */
  needsReview: boolean;
  reason: string | null;
}

/** What the input starts with: only a suggestion that needs no review is typed in; otherwise the user reads the photo. */
export function prefillOf(s: MeterSuggestion): string {
  return s.value !== null && !s.needsReview ? String(s.value) : "";
}

export function judgeReading(reply: OcrReply | null, previousValue: number): MeterSuggestion {
  if (!reply || reply.unreadable || reply.value === null) {
    return { value: null, confidence: reply?.confidence ?? 0, needsReview: true, reason: "Không đọc rõ dãy số trong ảnh — chụp lại gần hơn hoặc nhập tay." };
  }
  if (reply.value < previousValue) {
    return { value: reply.value, confidence: reply.confidence, needsReview: true, reason: "Số đọc được nhỏ hơn chỉ số cũ — có thể đọc sai hoặc đồng hồ đã thay. Kiểm tra lại ảnh." };
  }
  if (reply.confidence < OCR_MIN_CONFIDENCE) {
    return { value: reply.value, confidence: reply.confidence, needsReview: true, reason: "Độ tin cậy thấp — so lại từng chữ số với ảnh trước khi lưu." };
  }
  return { value: reply.value, confidence: reply.confidence, needsReview: false, reason: null };
}

/** Instructions for the vision model. The old reading is a digit-count hint only, never the expected answer. */
export function meterPrompt(utilityType: "electricity" | "water", previousValue: number): string {
  const meter = utilityType === "water" ? "đồng hồ nước (m³)" : "công tơ điện (kWh)";
  const digits = String(Math.trunc(previousValue)).length;
  return [
    `Ảnh chụp một ${meter} ở Việt Nam. Đọc chỉ số đang hiển thị trên mặt đồng hồ.`,
    "Quy tắc:",
    "- Chỉ đọc dãy số chỉ số tiêu thụ; bỏ qua số seri, mã vạch, năm sản xuất, nhãn dán.",
    utilityType === "water"
      ? "- Đồng hồ nước: chỉ lấy các ô số màu đen (m³), bỏ các ô/kim màu đỏ (phần lẻ)."
      : "- Công tơ điện: lấy phần nguyên kWh; nếu có ô số lẻ khác màu thì bỏ phần lẻ.",
    "- Chữ số đang lăn giữa hai số: lấy số nhỏ hơn.",
    `- Chỉ số tháng trước có khoảng ${digits} chữ số — chỉ để tham khảo độ dài, KHÔNG được đoán theo nó.`,
    "- Ảnh mờ, lóa, bị che hoặc không phải đồng hồ: unreadable = true, value = null.",
    'Trả lời DUY NHẤT một đối tượng JSON: {"value": number|null, "confidence": number 0..1, "unreadable": boolean, "notes": string|null}.',
  ].join("\n");
}
