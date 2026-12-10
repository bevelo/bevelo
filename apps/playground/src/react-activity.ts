// React 19.2 exposes <Activity>. The playground pins 19.1, whose DOM renderer
// already understands `Symbol.for("react.activity")`, so a fixture ported from
// a 19.2 tree can render it once the export exists on the React object the
// fixture snapshots at module evaluation. Called by main.ts before any fixture
// module loads.
import React from "react";

const REACT_ACTIVITY_TYPE = Symbol.for("react.activity");

export function installReactActivity(): void {
  const target = React as unknown as { Activity?: unknown };
  if (typeof target.Activity === "symbol") {
    return;
  }
  target.Activity = REACT_ACTIVITY_TYPE;
}
