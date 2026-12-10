import type { ActionResult } from "@smarthost/types";

export const DEMO_READ_ONLY_MESSAGE = "Bản demo không lưu dữ liệu. Kết nối máy chủ Homi để gửi yêu cầu thật.";

export function demoReadOnly<T>(): ActionResult<T> {
  return { ok: false, error: { code: "DEMO_READ_ONLY", message: DEMO_READ_ONLY_MESSAGE } };
}

export function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "name" in error && (error as Error).name === "NotImplementedError") {
    return "Chức năng này chưa được kết nối máy chủ.";
  }
  return "Không tải được dữ liệu. Kiểm tra kết nối mạng và thử lại.";
}
