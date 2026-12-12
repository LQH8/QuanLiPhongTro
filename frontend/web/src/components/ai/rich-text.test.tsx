import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { RichText } from "./rich-text";

describe("RichText", () => {
  it("renders bullets and bold as elements", () => {
    const { container } = render(<RichText text={"Tổng: **1.200.000 đ**\n- Phòng A101\n- Phòng B203"} />);
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector("strong")?.textContent).toBe("1.200.000 đ");
  });

  it("never injects HTML from model output", () => {
    const { container } = render(<RichText text={'<img src=x onerror="alert(1)"> **<b>x</b>**'} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).toContain("<img");
  });
});
