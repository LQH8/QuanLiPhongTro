import { Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { AiChat } from "@/components/ai/ai-chat";
import { PortalTitle } from "@/components/portal/portal-ui";
import { tenantContext } from "@/lib/page";
import { isAiConfigured } from "@/lib/env";

export const metadata = { title: "Trợ lý Homi" };

const SUGGESTIONS = [
  "Tháng này mình phải đóng bao nhiêu?",
  "Giải thích hóa đơn mới nhất",
  "Hạn đóng tiền là ngày nào?",
  "Trả tiền bằng QR thế nào?",
  "Giúp mình viết yêu cầu sửa vòi nước",
];

export default async function PortalAssistantPage() {
  await tenantContext();
  return (
    <>
      <PortalTitle title="Trợ lý Homi" icon={Sparkles} tone="teal" sub="Hỏi về hóa đơn, hạn đóng tiền, hợp đồng — trợ lý chỉ đọc dữ liệu của bạn." />
      {isAiConfigured() ? (
        <AiChat audience="tenant" suggestions={SUGGESTIONS} />
      ) : (
        <Card>
          <EmptyState icon={Sparkles} title="Trợ lý chưa được bật" description="Chủ nhà hoặc quản trị viên cần cấu hình trợ lý. Bạn quay lại sau nhé." />
        </Card>
      )}
    </>
  );
}
