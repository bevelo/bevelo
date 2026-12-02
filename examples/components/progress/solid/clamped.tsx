// The Solid port of components/progress/react/clamped.tsx (progress-clamped): the same
// props and visible behaviour, using @bevelo/solid.
import { Progress } from "@bevelo/solid";

/** 140 clamps to a full bar: aria-valuenow=100, data-percent=100. */
export function Example() {
  return (
    <div class="stack">
      <Progress value={140} label="Downloading update" showValue />
      <p class="muted">aria-valuenow is 100 and data-percent is 100.</p>
    </div>
  );
}
