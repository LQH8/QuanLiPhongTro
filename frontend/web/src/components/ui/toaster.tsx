"use client";

import * as React from "react";
import { Toaster as Sonner } from "sonner";

/**
 * Toasts slide in from the top-right on desktop and from the bottom on phones (thumb reach), stack with a
 * spring reflow (sonner). Use `toast(…, { action: { label: "Hoàn tác", onClick } })` for Undo.
 */
export function Toaster() {
  const [mobile, setMobile] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return (
    <Sonner
      position={mobile ? "bottom-center" : "top-right"}
      richColors
      closeButton
      duration={5000}
      toastOptions={{
        classNames: {
          toast: "font-sans text-[15px] rounded-2xl! border-border! shadow-pop! gap-3!",
          title: "font-semibold",
        },
      }}
    />
  );
}
