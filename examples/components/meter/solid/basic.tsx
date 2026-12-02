// The Solid port of components/meter/react/basic.tsx (meter-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Meter } from "@bevelo/solid";

/** valueText wins over the number when the meter is announced. */
export function Example() {
  return (
    <div class="stack">
      <Meter value={62} label="Disk used" valueText="62 percent" />
      <p class="muted">62 of 100</p>
    </div>
  );
}
