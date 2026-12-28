import { describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";

const refresh = vi.fn();
const toastSuccess = vi.fn();
const browserClient = vi.fn(() => null);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { success: (m: string) => toastSuccess(m) } }));
vi.mock("@/lib/supabase/client", () => ({ createSupabaseBrowserClient: () => browserClient() }));

const { createMockInvoiceStatusSource, noopInvoiceStatusSource, supabaseInvoiceStatusSource, toStatusChange, useInvoiceStatus } = await import("./use-invoice-status");
const { InvoiceLiveStatus } = await import("./invoice-live-status");

const INV = "11111111-1111-4111-8111-111111111111";

describe("useInvoiceStatus", () => {
  it("flips to paid when the source emits, and calls onPaid once", () => {
    const source = createMockInvoiceStatusSource();
    const onPaid = vi.fn();
    const { result } = renderHook(() => useInvoiceStatus({ invoiceId: INV, initialStatus: "issued", initialPaidAmount: 0, mode: "supabase", source, onPaid }));
    expect(result.current).toMatchObject({ status: "issued", paidAmount: 0, live: true });
    act(() => source.emit(INV, { status: "partially_paid", paidAmount: 1_000_000 }));
    expect(result.current.status).toBe("partially_paid");
    expect(onPaid).not.toHaveBeenCalled();
    act(() => source.emit(INV, { status: "paid", paidAmount: 3_300_000 }));
    act(() => source.emit(INV, { status: "paid", paidAmount: 3_300_000 }));
    expect(result.current).toMatchObject({ status: "paid", paidAmount: 3_300_000 });
    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("ignores events for other invoices and unsubscribes on unmount", () => {
    const source = createMockInvoiceStatusSource();
    const { result, unmount } = renderHook(() => useInvoiceStatus({ invoiceId: INV, initialStatus: "overdue", initialPaidAmount: 0, mode: "supabase", source }));
    act(() => source.emit("other", { status: "paid", paidAmount: 1 }));
    expect(result.current.status).toBe("overdue");
    expect(source.listeners(INV)).toBe(1);
    unmount();
    expect(source.listeners(INV)).toBe(0);
  });

  it("does not subscribe for an invoice that can no longer change", () => {
    const source = createMockInvoiceStatusSource();
    renderHook(() => useInvoiceStatus({ invoiceId: INV, initialStatus: "paid", initialPaidAmount: 5, mode: "supabase", source }));
    expect(source.listeners(INV)).toBe(0);
  });

  it("demo mode: no-op (no browser client, nothing simulated)", () => {
    browserClient.mockClear();
    const { result } = renderHook(() => useInvoiceStatus({ invoiceId: INV, initialStatus: "issued", initialPaidAmount: 0, mode: "demo" }));
    expect(browserClient).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ status: "issued", live: false });
    expect(noopInvoiceStatusSource.subscribe(INV, () => undefined)()).toBeUndefined();
  });

  it("supabase source listens to UPDATEs of exactly that invoice and parses payloads defensively", () => {
    let handler: ((p: unknown) => void) | undefined;
    const channel = {
      on: vi.fn((_e: string, filter: Record<string, string>, cb: (p: unknown) => void) => {
        expect(filter).toEqual({ event: "UPDATE", schema: "public", table: "invoices", filter: `id=eq.${INV}` });
        handler = cb;
        return channel;
      }),
      subscribe: vi.fn((cb: (s: string) => void) => {
        cb("SUBSCRIBED");
        return channel;
      }),
    };
    const client = { channel: vi.fn(() => channel), removeChannel: vi.fn(async () => "ok") };
    const changes: unknown[] = [];
    const ready = vi.fn();
    const stop = supabaseInvoiceStatusSource(client as never).subscribe(INV, (c) => changes.push(c), ready);
    handler?.({ new: { status: "paid", paid_amount: "3300000" } });
    handler?.({ new: { status: "hacked" } });
    handler?.({});
    expect(changes).toEqual([{ status: "paid", paidAmount: 3_300_000 }]);
    expect(ready).toHaveBeenCalledWith(true);
    stop();
    expect(client.removeChannel).toHaveBeenCalledWith(channel);
    expect(toStatusChange(null)).toBeNull();
  });
});

describe("InvoiceLiveStatus", () => {
  it("shows 'Đã thanh toán', toasts and refreshes the server view when the bank payment lands", () => {
    const source = createMockInvoiceStatusSource();
    render(<InvoiceLiveStatus invoiceId={INV} status="issued" paidAmount={0} mode="supabase" source={source} />);
    expect(screen.getByRole("status")).toHaveTextContent("tự cập nhật");
    act(() => source.emit(INV, { status: "paid", paidAmount: 3_300_000 }));
    expect(screen.getByRole("status")).toHaveTextContent("Đã thanh toán");
    expect(toastSuccess).toHaveBeenCalledWith(expect.stringContaining("hóa đơn đã thanh toán"));
    expect(refresh).toHaveBeenCalled();
  });
});

describe("InvoiceLiveStatus — part of the money arrived", () => {
  it("reloads the page so the QR asks only for what is left", () => {
    refresh.mockClear();
    const source = createMockInvoiceStatusSource();
    render(<InvoiceLiveStatus invoiceId={INV} status="issued" paidAmount={0} mode="supabase" source={source} />);
    expect(refresh).not.toHaveBeenCalled();
    act(() => source.emit(INV, { status: "partially_paid", paidAmount: 1_000_000 }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
