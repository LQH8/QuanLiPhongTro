/**
 * The one page canvas (globals.css → .app-canvas), rendered once by the root layout: fixed to the full viewport
 * behind everything — sidebar, top bar, gutters and cards included — so wrappers never need a background of their
 * own. Base tint + three soft light pools, a faint floor-plan motif, film grain and a slow weather layer (dust in
 * the sunbeam / drizzle at night). Purely decorative: aria-hidden, pointer-events none; the weather is removed and
 * the drift frozen under reduced motion (OS setting or the in-app switch).
 *
 * Workspaces (owner, portal, admin) get the calm default. Pages that want the vivid look render <VividCanvas />.
 */
export function AppCanvas() {
  return (
    <div aria-hidden className="app-canvas">
      <span className="canvas-weather">
        <span className="canvas-weather-layer canvas-weather-far" />
        <span className="canvas-weather-layer" />
      </span>
      <span className="canvas-drift canvas-drift-house" />
      <span className="canvas-drift canvas-drift-plan" />
      <span className="canvas-drift canvas-drift-window" />
      <span className="canvas-town">
        <span />
      </span>
    </div>
  );
}

/**
 * Marker for the vivid canvas (landing, auth, onboarding, invitations, /r/[token]): full-strength pools, an
 * unmasked motif, the drifting outline blocks and the townhouse skyline with warm lit windows. CSS picks it up
 * with html:has([data-canvas="vivid"]), so it switches on client navigation without any state.
 */
export function VividCanvas() {
  return <span hidden data-canvas="vivid" />;
}
