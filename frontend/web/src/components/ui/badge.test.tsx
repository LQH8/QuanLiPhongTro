import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { INVOICE_STATUS, ROOM_STATUS } from "@smarthost/shared";
import { StatusBadge } from "./badge";

describe("StatusBadge", () => {
  it("always renders the Vietnamese label (not color only)", () => {
    render(<StatusBadge status="overdue" map={INVOICE_STATUS} />);
    expect(screen.getByText("Quá hạn")).toBeInTheDocument();
  });
  it("applies the tone class for the status", () => {
    render(<StatusBadge status="occupied" map={ROOM_STATUS} />);
    expect(screen.getByText("Đang thuê").className).toContain("text-success");
  });
});
