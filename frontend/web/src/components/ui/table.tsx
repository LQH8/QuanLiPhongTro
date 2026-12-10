import * as React from "react";
import { cn } from "@/lib/utils";

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn("w-full border-collapse text-sm", className)} {...props} />
    </div>
  );
}
export function THead(props: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className="border-b border-border bg-surface-muted/70" {...props} />;
}
export function TBody(props: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className="divide-y divide-border" {...props} />;
}
/**
 * Row hover is instant-fast (--dur-instant): pointer sweeps across many rows, anything slower trails behind.
 * `data-new` marks a row that just appeared (e.g. after save): one brand-soft flash fading over 1.2 s.
 */
export function TR({ className, "data-new": isNew, ...props }: React.HTMLAttributes<HTMLTableRowElement> & { "data-new"?: boolean }) {
  return (
    <tr
      data-new={isNew ? "" : undefined}
      className={cn("transition-colors duration-(--dur-instant) ease-(--ease-standard) hover:bg-surface-muted/50 data-new:animate-highlight", className)}
      {...props}
    />
  );
}
export function TH({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn("whitespace-nowrap px-4 py-2.5 text-left text-[13px] font-medium text-muted-foreground-subtle", className)}
      {...props}
    />
  );
}
export function TD({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("px-4 py-3 align-middle text-foreground", className)} {...props} />;
}

/**
 * Responsive data list: a table from md up, compact cards below md.
 *
 * Mobile layout (docs/COMPONENT_GUIDELINE.md — Data Table): when any column declares `mobile`, each row becomes a two-line card
 *   line 1: `title` (identifier)            · `badge` (status)
 *   line 2: `subtitle` columns joined " · " · `value` (the key figure, with its header as a small label)
 * so labels are not repeated on every row. Columns without a role and not `hideOnMobile` follow as a compact list.
 * Tables that declare no roles keep the label/value list (`primary` = card title).
 */
export type MobileRole = "title" | "badge" | "subtitle" | "value";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  className?: string;
  align?: "left" | "right";
  primary?: boolean;
  hideOnMobile?: boolean;
  /** Keep the cell on one line on desktop (ids, periods, money). */
  nowrap?: boolean;
  mobile?: MobileRole;
}

function MobileCard<T>({ row, columns }: { row: T; columns: Column<T>[] }) {
  const pick = (role: MobileRole) => columns.filter((c) => c.mobile === role);
  const [title] = pick("title");
  const [badge] = pick("badge");
  const subtitles = pick("subtitle");
  const [value] = pick("value");
  const rest = columns.filter((c) => !c.mobile && !c.hideOnMobile && !c.primary);
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 font-medium">{title ? title.cell(row) : null}</div>
        {badge ? <div className="shrink-0">{badge.cell(row)}</div> : null}
      </div>
      {subtitles.length || value ? (
        <div className="mt-1 flex items-end justify-between gap-3">
          <p className="min-w-0 text-sm text-muted-foreground">
            {subtitles.map((c, i) => (
              <React.Fragment key={c.key}>
                {i > 0 ? <span aria-hidden> · </span> : null}
                {c.cell(row)}
              </React.Fragment>
            ))}
          </p>
          {value ? (
            <div className="shrink-0 text-right">
              <span className="block text-xs text-muted-foreground">{value.header}</span>
              <span className="text-sm font-semibold tabular-nums">{value.cell(row)}</span>
            </div>
          ) : null}
        </div>
      ) : null}
      {rest.length ? (
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          {rest.map((c) => (
            <React.Fragment key={c.key}>
              <dt className="text-muted-foreground">{c.header}</dt>
              <dd className={cn("text-right", c.align === "right" && "tabular-nums")}>{c.cell(row)}</dd>
            </React.Fragment>
          ))}
        </dl>
      ) : null}
    </>
  );
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  caption,
  isNew,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  caption?: string;
  /** Rows that just appeared get one highlight flash (see TR `data-new`). */
  isNew?: (row: T) => boolean;
}) {
  const primary = columns.find((c) => c.primary) ?? columns[0];
  const hasRoles = columns.some((c) => c.mobile);
  return (
    <>
      <div className="hidden md:block">
        <Table>
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <THead>
            <tr>
              {columns.map((c) => (
                <TH key={c.key} className={cn(c.align === "right" && "text-right", c.className)}>
                  {c.header}
                </TH>
              ))}
            </tr>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={rowKey(row)} data-new={isNew?.(row)}>
                {columns.map((c) => (
                  <TD key={c.key} className={cn(c.align === "right" && "text-right tabular-nums", c.nowrap && "whitespace-nowrap", c.className)}>
                    {c.cell(row)}
                  </TD>
                ))}
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
      <ul className="divide-y divide-border md:hidden" aria-label={caption}>
        {rows.map((row) => (
          <li key={rowKey(row)} data-new={isNew?.(row) ? "" : undefined} className="px-4 py-3 data-new:animate-highlight">
            {hasRoles ? (
              <MobileCard row={row} columns={columns} />
            ) : (
              <>
                {primary ? <div className="mb-1.5 font-medium">{primary.cell(row)}</div> : null}
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  {columns
                    .filter((c) => c !== primary && !c.hideOnMobile)
                    .map((c) =>
                      c.header ? (
                        <React.Fragment key={c.key}>
                          <dt className="text-muted-foreground">{c.header}</dt>
                          <dd className={cn("min-w-0 text-right", c.align === "right" && "tabular-nums")}>{c.cell(row)}</dd>
                        </React.Fragment>
                      ) : (
                        // Unlabelled action column: full width row so buttons never overflow the card.
                        <dd key={c.key} className="col-span-2 mt-2 flex min-w-0 justify-end empty:hidden">{c.cell(row)}</dd>
                      ),
                    )}
                </dl>
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
