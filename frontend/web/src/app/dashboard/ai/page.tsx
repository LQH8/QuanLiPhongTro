import { BookOpen, MessageSquareText, PenLine, ShieldCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { ownerContext } from "@/lib/page";
import { isAiConfigured, isDemoMode } from "@/lib/env";

export const metadata = { title: "Trợ lý AI" };

const capabilities = [
  { title: "Hỏi về phòng, tiền nợ", icon: MessageSquareText, tone: "blue" },
  { title: "Hỏi nội quy, hợp đồng", icon: BookOpen, tone: "navy" },
  { title: "Soạn tin nhắc đóng tiền", icon: PenLine, tone: "green" },
  { title: "Không tự ghi dữ liệu tiền", icon: ShieldCheck, tone: "gray" },
] as const;

export default async function AiAssistantPage() {
  await ownerContext("ai.use");
  const configured = isAiConfigured();
  const demo = isDemoMode();
  return (
    <>
      <PageHeader title="Trợ lý AI" actions={<Badge tone={configured && !demo ? "success" : "warning"}>{configured && !demo ? "Đã cấu hình" : "Chưa kết nối"}</Badge>} />
      <Card className="mb-5 border-warning/40 bg-warning-soft">
        <CardContent className="text-[15px]">
          <div>
            <p className="font-semibold text-warning-strong">Trợ lý AI chưa hoạt động</p>
            <p className="mt-1 text-muted-foreground">
              {demo
                ? "Bản demo không gọi mô hình AI để tránh trả lời bằng dữ liệu giả."
                : configured
                  ? "Đã có khóa API nhưng luồng hội thoại (adapter LLM + công cụ truy vấn có phân quyền) chưa được triển khai ở phiên bản này."
                  : "Thiết lập biến môi trường ANTHROPIC_API_KEY và AI_MODEL_DEFAULT phía máy chủ để bật trợ lý."}{" "}
              Màn hình này không hiển thị câu trả lời mẫu.
            </p>
          </div>
        </CardContent>
      </Card>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Sắp có">
        {capabilities.map((c) => (
          <li key={c.title} className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-surface px-3 py-5 text-center shadow-card">
            <IconTile icon={c.icon} tone={c.tone} size="lg" />
            <h2 className="text-[15px] font-semibold leading-tight text-foreground">{c.title}</h2>
          </li>
        ))}
      </ul>
    </>
  );
}
