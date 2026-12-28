import { unstable_rethrow } from "next/navigation";
import type { ActionResult } from "@smarthost/types";

/** What `fetch` rejects with when there is no connection: Chrome, Firefox and Safari word it differently. */
const isConnectionError = (error: unknown) => error instanceof TypeError && /fetch|network|load failed|connection/i.test(error.message);

/**
 * Every Server Action call made from the browser goes through here. Without it a dropped connection rejects the call,
 * and React replaces the whole page with the error screen: everything typed in the open form is lost.
 */
export async function safeAction<T>(call: Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await call;
  } catch (error) {
    unstable_rethrow(error); // redirect() / notFound() are not failures
    // The request may have reached the server before the connection dropped, so never say "nothing was saved".
    const message = isConnectionError(error)
      ? "Mất kết nối mạng nên chưa rõ đã lưu hay chưa. Khi có mạng, hãy kiểm tra lại trước khi bấm lần nữa."
      : "Máy chủ chưa trả lời được. Tải lại trang để kiểm tra rồi thử lại.";
    return { ok: false, error: { code: "EXTERNAL_SERVICE_ERROR", message } };
  }
}
