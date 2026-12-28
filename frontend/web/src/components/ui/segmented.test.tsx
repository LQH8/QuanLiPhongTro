import { Suspense, type ReactElement } from "react";
import { act, render, screen } from "@testing-library/react";
import { Layers } from "lucide-react";
import { expect, it, vi } from "vitest";
import { Segmented } from "./segmented";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

/** What a server page's `<Icon />` prop becomes when React sends it as a separate chunk (large pages): a lazy node. */
function lazyNode(node: ReactElement) {
  const loaded = Promise.resolve(node);
  let value: ReactElement | undefined;
  void loaded.then((v) => (value = v));
  return {
    $$typeof: Symbol.for("react.lazy"),
    _payload: loaded,
    _init: () => {
      if (value) return value;
      throw loaded;
    },
  } as unknown as ReactElement;
}

it("shows an icon given as a component, an element, or an element that arrives late", async () => {
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <Segmented
          label="Loại"
          value="a"
          items={[
            { value: "a", href: "/a", label: "A", icon: Layers },
            { value: "b", href: "/b", label: "B", icon: <i data-testid="ready" /> },
            { value: "c", href: "/c", label: "C", icon: lazyNode(<i data-testid="late" />) },
          ]}
        />
      </Suspense>,
    );
  });
  expect(await screen.findByTestId("late")).toBeInTheDocument();
  expect(screen.getByTestId("ready")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "A" }).querySelector("svg")).not.toBeNull();
});
