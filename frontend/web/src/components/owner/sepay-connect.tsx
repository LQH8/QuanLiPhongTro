"use client";

import { useState, useTransition } from "react";
import { KeyRound, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CopyValue } from "@/components/ui/copy-value";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { createSepayKeyAction, deleteSepayKeyAction } from "@/lib/server/owner-actions";

const GUIDE = "[&_strong]:font-semibold [&_strong]:text-foreground";

/** Create / replace / remove the landlord's own SePay key, and the steps to paste it into SePay. */
export function SepayConnect({ webhookUrl, connected }: { webhookUrl: string; connected: boolean }) {
  // the raw key lives only here, until the page is left; the server keeps its hash
  const [key, setKey] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const create = async () => {
    const r = await safeAction(createSepayKeyAction());
    if (r.ok) setKey(r.data.key);
    return toastResult(r, "Đã tạo khóa kết nối");
  };
  return (
    <div className="grid gap-4">
      {key ? (
        <div className="min-w-0 rounded-2xl border border-warning/30 bg-warning-soft p-4">
          <p className="font-semibold text-warning-strong">Sao chép khóa ngay, khóa chỉ hiện một lần</p>
          <CopyValue value={key} label="khóa kết nối" className="mt-1 max-w-full" valueClassName="min-w-0 break-all text-[15px]" />
          <p className="mt-1 text-[14px] text-muted-foreground-subtle">Không gửi khóa này cho người khác.</p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {connected ? (
          <>
            <ConfirmDialog
              trigger={
                <Button variant="secondary">
                  <KeyRound aria-hidden /> Tạo khóa mới
                </Button>
              }
              title="Tạo khóa mới?"
              description="Khóa cũ ngừng hoạt động ngay. Bạn phải dán khóa mới vào SePay thì tiền về mới tự khớp tiếp."
              confirmLabel="Tạo khóa mới"
              onConfirm={create}
            />
            <ConfirmDialog
              trigger={
                <Button variant="outline">
                  <Unplug aria-hidden /> Ngắt kết nối
                </Button>
              }
              title="Ngắt kết nối SePay?"
              description="Tiền chuyển khoản sẽ không tự khớp qua khóa này nữa. Các khoản đã ghi nhận vẫn giữ nguyên."
              confirmLabel="Ngắt kết nối"
              onConfirm={async () => {
                const done = toastResult(await safeAction(deleteSepayKeyAction()), "Đã ngắt kết nối SePay");
                if (done) setKey(null);
                return done;
              }}
            />
          </>
        ) : (
          <Button loading={pending} onClick={() => start(async () => void (await create()))}>
            <KeyRound aria-hidden /> Tạo khóa kết nối
          </Button>
        )}
      </div>
      <details className="group rounded-2xl border border-border" open={Boolean(key) || undefined}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-[15px] font-semibold text-foreground [&::-webkit-details-marker]:hidden">
          Cách nối ngân hàng với SePay
          <span aria-hidden className="text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none">▾</span>
        </summary>
        <ol className={`list-decimal space-y-2.5 border-t border-border py-4 pl-9 pr-4 text-[15px] text-muted-foreground-subtle ${GUIDE}`}>
          <li>
            Đăng ký tại{" "}
            <a href="https://my.sepay.vn" target="_blank" rel="noreferrer" className="font-semibold text-secondary hover:underline">
              my.sepay.vn
            </a>{" "}
            và liên kết đúng tài khoản ngân hàng bạn đã thêm ở trên.
          </li>
          <li>
            Ở trang này, bấm <strong>Tạo khóa kết nối</strong> rồi sao chép khóa.
          </li>
          <li>
            Trong SePay, mở <strong>Webhooks</strong>, bấm <strong>Thêm webhook</strong>. Chọn sự kiện <strong>Có tiền vào</strong>, định dạng <strong>JSON</strong> và dán địa chỉ này:
            <CopyValue value={webhookUrl} label="địa chỉ webhook" className="mt-1 flex max-w-full text-foreground" valueClassName="min-w-0 break-all text-[14px]" />
          </li>
          <li>Chọn tài khoản ngân hàng nhận tiền phòng.</li>
          <li>
            Ở bước <strong>Bảo mật</strong>, chọn <strong>API Key</strong> và dán khóa vừa sao chép.
          </li>
          <li>
            Bật <strong>Tự động gửi lại khi server trả lỗi</strong> rồi lưu. Khi có giao dịch đầu tiên, trạng thái ở đây sẽ đổi thành “Đã nhận tín hiệu”.
          </li>
        </ol>
      </details>
    </div>
  );
}
