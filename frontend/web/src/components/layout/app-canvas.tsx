import { cn } from "@/lib/utils";

/**
 * Fixed page canvas (globals.css → .app-canvas): base tint, three soft light pools, a faint floor-plan motif and fine
 * grain. `calm` (default) is for workspaces — owner, portal, admin — where people read money and meter tables;
 * `vivid` is for landing, auth, onboarding and the room QR page, and adds slow-drifting architectural outlines.
 * Purely decorative: aria-hidden, pointer-events none, frozen under reduced motion.
 */
export function AppCanvas({ variant = "calm" }: { variant?: "calm" | "vivid" }) {
  return (
    <div aria-hidden className={cn("app-canvas", variant === "vivid" && "app-canvas-vivid")}>
      {variant === "vivid" ? (
        <>
          <span className="canvas-drift canvas-drift-house" />
          <span className="canvas-drift canvas-drift-plan" />
          <span className="canvas-drift canvas-drift-window" />
        </>
      ) : null}
    </div>
  );
}
