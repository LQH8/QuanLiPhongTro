import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveRefresh } from "./live-refresh";

const refresh = vi.fn();
const router = { refresh };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const focus = () => act(() => void window.dispatchEvent(new Event("focus")));

describe("LiveRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockClear();
  });
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("reads again on return to the tab, at most once in 30 seconds, and every two minutes", () => {
    render(<LiveRefresh />);
    focus();
    expect(refresh).toHaveBeenCalledTimes(0);
    pass(31_000);
    focus();
    focus();
    expect(refresh).toHaveBeenCalledTimes(1);
    pass(120_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("waits while a dialog is open or a field is being typed in", () => {
    render(<LiveRefresh />);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    pass(120_000);
    dialog.remove();
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    pass(120_000);
    expect(refresh).not.toHaveBeenCalled();
    input.blur();
    focus();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("asks for nothing in a hidden tab or after leaving", () => {
    const view = render(<LiveRefresh />);
    const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    pass(240_000);
    expect(refresh).not.toHaveBeenCalled();
    visible.mockRestore();
    view.unmount();
    pass(240_000);
    expect(refresh).not.toHaveBeenCalled();
  });
});
