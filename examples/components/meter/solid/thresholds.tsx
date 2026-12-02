// The Solid port of components/meter/react/thresholds.tsx (meter-thresholds): the same
// props and visible behaviour, using @bevelo/solid.
import { Meter } from "@bevelo/solid";

/** Same value, three optimum placements: the state follows the HTML rules. */
export function Example() {
  return (
    <div class="stack">
      <Meter value={90} low={20} high={80} optimum={10} label="Response time" valueText="90 ms" />
      <p class="muted">Optimum below low: 90 is in the high region, so critical.</p>
      <Meter value={90} low={20} high={80} optimum={50} label="Stock level" valueText="90 units" />
      <p class="muted">Optimum in the middle: 90 is outside the middle, so critical too.</p>
      <Meter value={90} low={20} high={80} optimum={95} label="Capacity" valueText="90 percent" />
      <p class="muted">Optimum above high: 90 is in the high region, so optimal.</p>
    </div>
  );
}
