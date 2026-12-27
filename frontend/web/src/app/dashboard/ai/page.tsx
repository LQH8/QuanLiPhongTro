import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Sparkles } from "lucide-react";
import { AiChat } from "@/components/ai/ai-chat";
import { ownerContext } from "@/lib/page";
import { isAiConfigured, isDemoMode } from "@/lib/env";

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
                Homi chưa mở trợ lý cho hệ thống này. Phòng, hóa đơn, thu tiền và các phần khác vẫn dùng bình thường. Cần trợ lý thì báo bộ phận hỗ trợ của Homi.
              </p>
            </div>
          </div>
        </Card>
      )}
    </>
  );
}
