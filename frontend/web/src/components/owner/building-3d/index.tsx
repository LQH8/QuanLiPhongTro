"use client";

/**
 * Phòng › 3D entry point. three.js + react-three-fiber (~250 kB gz) load only when the 3D view is opened, in the
 * browser (ssr: false — WebGL has no server), with a calm placeholder while the chunk downloads.
 */
import dynamic from "next/dynamic";
import type { Building3DViewProps } from "./view";

function Loading() {
  return (
    <div
      role="status"
      className="flex h-[72svh] min-h-[460px] flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-surface-muted md:h-[min(74vh,760px)]"
    >
      <svg viewBox="0 0 64 64" className="size-16 text-secondary motion-safe:animate-pulse" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinejoin="round" aria-hidden>
        <path d="M8 26 32 10l24 16" />
        <path d="M14 24v30h36V24" />
        <path d="M24 54V38h16v16" />
        <path d="M24 30h4M36 30h4" />
      </svg>
      <p className="text-[15px] font-medium text-muted-foreground">Đang dựng mô hình 3D…</p>
    </div>
  );
}

const View = dynamic(() => import("./view"), { ssr: false, loading: Loading });

export function Building3D(props: Building3DViewProps) {
  return <View {...props} />;
}
export type { Building3DViewProps };
