import * as React from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface FilterOption {
  value: string;
  label: string;
}

/** Plain GET form → server-side filtering via searchParams (works without client JS). */
export function FilterBar({
  action,
  search,
  selects = [],
  extra,
  inline = false,
}: {
  action: string;
  search?: { name: string; placeholder: string; defaultValue?: string | undefined };
  selects?: Array<{ name: string; label: string; options: FilterOption[]; defaultValue?: string | undefined; allLabel?: string; required?: boolean }>;
  extra?: React.ReactNode;
  /** ≥ lg: one row that never wraps — the search box flexes, selects shrink, "Lọc" stays on the row */
  inline?: boolean;
}) {
  return (
    <form action={action} method="get" role="search" className={cn("grid grid-cols-2 gap-2 border-b border-border p-4 sm:flex sm:flex-row sm:flex-wrap sm:items-center", inline && "lg:flex-nowrap")}>
      {search ? (
        <div className={cn("relative col-span-2 sm:w-72", inline && "lg:w-auto lg:min-w-44 lg:flex-1")}>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input name={search.name} defaultValue={search.defaultValue} placeholder={search.placeholder} aria-label={search.placeholder} className="pl-9" />
        </div>
      ) : null}
      {selects.map((s) => (
        <Select key={s.name} name={s.name} defaultValue={s.defaultValue ?? ""} aria-label={s.label} className={cn("min-w-0 sm:w-48", inline && "lg:w-40 lg:shrink xl:w-44")}>
          {s.required ? null : <option value="">{s.allLabel ?? `Tất cả ${s.label.toLowerCase()}`}</option>}
          {s.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      ))}
      {extra ? <div className="col-span-2 flex flex-col gap-2 sm:contents">{extra}</div> : null}
      <Button type="submit" variant="outline" className={cn(selects.length % 2 === 0 && "col-span-2", inline && "lg:shrink-0")}>
        Lọc
      </Button>
    </form>
  );
}
