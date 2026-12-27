import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { IconTile } from "@/components/ui/icon-tile";
import { Input, Select } from "@/components/ui/input";

/**
 * Xuất báo cáo: one plain GET form, two targets — CSV download (/dashboard/reports/export, generated on the server for the
 * signed-in owner) and a print-friendly page (/print/reports, the browser's "Lưu dưới dạng PDF"). Works without JS.
 */
export function ReportExportPanel({ defaultFrom, defaultTo, properties }: { defaultFrom: string; defaultTo: string; properties: Array<{ id: string; name: string }> }) {
  return (
    <Card className="mt-5" aria-labelledby="report-export-title">
      <CardHeader>
        <CardTitle id="report-export-title">
          <IconTile icon={FileSpreadsheet} tone="navy" size="sm" /> Xuất báo cáo
        </CardTitle>
      </CardHeader>
      <form method="get" action="/dashboard/reports/export" className="grid gap-4 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr_auto] lg:items-end">
        <FormField id="rx-from" label="Từ tháng" required>
          <Input type="month" name="from" defaultValue={defaultFrom} required />
        </FormField>
        <FormField id="rx-to" label="Đến tháng" required>
          <Input type="month" name="to" defaultValue={defaultTo} required />
        </FormField>
        <FormField id="rx-property" label="Khu trọ">
          <Select name="property" defaultValue="">
            <option value="">Tất cả khu trọ</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </FormField>
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-1">
          <Button type="submit" variant="secondary">
            <Download aria-hidden /> Tải CSV
          </Button>
          <Button type="submit" variant="outline" formAction="/print/reports" formTarget="_blank">
            <Printer aria-hidden /> Bản in / PDF
          </Button>
        </div>
        <p className="text-[13px] text-muted-foreground-subtle sm:col-span-2 lg:col-span-4">
          Gồm doanh thu theo tháng (phát sinh, thực thu, chi phí, lãi lỗ) và bảng công nợ theo phòng. Tệp CSV mở được bằng Excel; tối đa 24 tháng mỗi lần.
        </p>
      </form>
    </Card>
  );
}
