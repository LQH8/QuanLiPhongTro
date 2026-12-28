"use client";

import * as React from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DataMode, InvoiceStatus } from "@smarthost/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Live invoice status for the renter portal.
 *
 * DATA_MODE=supabase: subscribes to Supabase Realtime `postgres_changes` (UPDATE on public.invoices, one id). Realtime
 * applies the renter's RLS to every event (invoices_select), and `invoices` is in the `supabase_realtime` publication
 * (migration 20261216000900). The status only ever changes server-side (SePay webhook → apply_payment()); this hook
 * never writes anything and never "confirms" a payment.
 * DATA_MODE=demo: no-op source — nothing is simulated. Tests inject createMockInvoiceStatusSource().
 */
export interface InvoiceStatusChange {
  status: InvoiceStatus;
  paidAmount: number;
}

export interface InvoiceStatusSource {
  /** Start listening; returns the unsubscribe function. `onReady(true)` once the channel is live. */
  subscribe(invoiceId: string, onChange: (change: InvoiceStatusChange) => void, onReady?: (live: boolean) => void): () => void;
}

const INVOICE_STATUSES: ReadonlySet<string> = new Set(["draft", "issued", "partially_paid", "paid", "overdue", "void"]);

/** Parse a Realtime row payload defensively (unknown shape from the wire). */
export function toStatusChange(row: unknown): InvoiceStatusChange | null {
  if (!row || typeof row !== "object") return null;
  const r = row as { status?: unknown; paid_amount?: unknown };
  if (typeof r.status !== "string" || !INVOICE_STATUSES.has(r.status)) return null;
  const paid = Number(r.paid_amount ?? 0);
  return { status: r.status as InvoiceStatus, paidAmount: Number.isFinite(paid) ? paid : 0 };
}

export const noopInvoiceStatusSource: InvoiceStatusSource = {
  subscribe: () => () => undefined,
};

export function supabaseInvoiceStatusSource(client: SupabaseClient): InvoiceStatusSource {
  return {
    subscribe(invoiceId, onChange, onReady) {
      const channel = client
        .channel(`invoice-status:${invoiceId}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "invoices", filter: `id=eq.${invoiceId}` }, (payload) => {
          const change = toStatusChange((payload as { new?: unknown }).new);
          if (change) onChange(change);
        })
        .subscribe((status) => onReady?.(status === "SUBSCRIBED"));
      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}

/** In-memory source for tests / storybook: `emit()` pushes a change to the subscribers of that invoice. */
export function createMockInvoiceStatusSource(): InvoiceStatusSource & { emit(invoiceId: string, change: InvoiceStatusChange): void; listeners(invoiceId: string): number } {
  const subs = new Map<string, Set<(c: InvoiceStatusChange) => void>>();
  return {
    subscribe(invoiceId, onChange, onReady) {
      const set = subs.get(invoiceId) ?? new Set();
      set.add(onChange);
      subs.set(invoiceId, set);
      onReady?.(true);
      return () => set.delete(onChange);
    },
    emit(invoiceId, change) {
      subs.get(invoiceId)?.forEach((fn) => fn(change));
    },
    listeners: (invoiceId) => subs.get(invoiceId)?.size ?? 0,
  };
}

function defaultSource(mode: DataMode): InvoiceStatusSource {
  if (mode !== "supabase") return noopInvoiceStatusSource;
  const client = createSupabaseBrowserClient();
  return client ? supabaseInvoiceStatusSource(client) : noopInvoiceStatusSource;
}

export function useInvoiceStatus(opts: {
  invoiceId: string;
  initialStatus: InvoiceStatus;
  initialPaidAmount: number;
  mode: DataMode;
  /** override (tests); default: Realtime in supabase mode, no-op in demo */
  source?: InvoiceStatusSource;
  /** called once when the invoice turns "paid" while the page is open */
  onPaid?: (change: InvoiceStatusChange) => void;
}): InvoiceStatusChange & { live: boolean } {
  const { invoiceId, initialStatus, initialPaidAmount, mode, source, onPaid } = opts;
  const [state, setState] = React.useState<InvoiceStatusChange>({ status: initialStatus, paidAmount: initialPaidAmount });
  const [live, setLive] = React.useState(false);
  const onPaidRef = React.useRef(onPaid);
  const statusRef = React.useRef(initialStatus);
  React.useEffect(() => {
    onPaidRef.current = onPaid;
  });

  // New server props (router.refresh / another invoice) reset the local state — adjusted during render, not in an effect.
  const propsKey = `${invoiceId}|${initialStatus}|${initialPaidAmount}`;
  const [seenKey, setSeenKey] = React.useState(propsKey);
  if (seenKey !== propsKey) {
    setSeenKey(propsKey);
    setState({ status: initialStatus, paidAmount: initialPaidAmount });
  }
  React.useEffect(() => {
    statusRef.current = initialStatus;
  }, [invoiceId, initialStatus]);

  React.useEffect(() => {
    // nothing can change any more: don't hold a socket open
    if (initialStatus === "paid" || initialStatus === "void" || initialStatus === "draft") return;
    const src = source ?? defaultSource(mode);
    const unsubscribe = src.subscribe(
      invoiceId,
      (change) => {
        const was = statusRef.current;
        statusRef.current = change.status;
        setState(change);
        if (change.status === "paid" && was !== "paid") onPaidRef.current?.(change);
      },
      setLive,
    );
    return () => {
      setLive(false);
      unsubscribe();
    };
  }, [invoiceId, initialStatus, mode, source]);

  return { ...state, live };
}
