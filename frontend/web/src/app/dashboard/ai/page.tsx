import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { KeyRound, ShieldCheck, Sparkles } from "lucide-react";
import { AiChat } from "@/components/ai/ai-chat";
import { ownerContext } from "@/lib/page";
import { aiKeyName, isAiConfigured, isDemoMode } from "@/lib/env";

export const metadata = { title: "Trợ lý AI" };

const SUGGESTIONS = [
  "Tóm tắt tình hình tháng này",
  "Ai còn nợ tiền phòng?",
  "Phòng nào đang trống?",
  "Hợp đồng nào sắp hết hạn?",
  "Soạn tin nhắc đóng tiền cho phòng quá hạn",
  "Doanh thu 6 tháng gần đây thế nào?",
];

export default async function AiAssistantPage() {
  await ownerContext("ai.use");
  const configured = isAiConfigured();
  return (
    <>
      <PageHeader
        title="Trợ lý AI"
        description="Hỏi về phòng, hóa đơn, hợp đồng, doanh thu — trợ lý chỉ đọc dữ liệu của bạn, không tự sửa gì."
        actions={<Badge tone={configured ? "success" : "warning"}>{configured ? (isDemoMode() ? "Đang dùng dữ liệu mẫu" : "Đang hoạt động") : "Chưa bật"}</Badge>}
      />
      {configured ? (
        <AiChat audience="owner" suggestions={SUGGESTIONS} />
      ) : (
        <Card className="surface-tint p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <span className="grid size-16 shrink-0 place-items-center rounded-3xl bg-brand-bright text-primary shadow-lift">
              <Sparkles className="size-8" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="font-display text-[22px] font-extrabold text-primary">Trợ lý AI chưa được bật</p>
              <p className="mt-1 max-w-xl text-[15px] text-muted-foreground-subtle">
                Quản trị viên cần đặt khóa <code className="rounded bg-surface-muted px-1.5 py-0.5 text-[13px]">{aiKeyName()}</code> trong biến môi trường phía máy chủ rồi khởi động lại.
              </p>
              <ul className="mt-4 grid gap-2 text-[15px] sm:grid-cols-2">
                <li className="flex items-center gap-2 rounded-2xl bg-surface px-3 py-2.5 shadow-card">
                  <KeyRound className="size-5 shrink-0 text-warning-strong" aria-hidden /> Khóa chỉ nằm ở máy chủ, không lộ ra trình duyệt
                </li>
                <li className="flex items-center gap-2 rounded-2xl bg-surface px-3 py-2.5 shadow-card">
                  <ShieldCheck className="size-5 shrink-0 text-success-strong" aria-hidden /> Chỉ đọc dữ liệu thuộc tài khoản của bạn
                </li>
              </ul>
            </div>
          </div>
        </Card>
      )}
    </>
  );
}
