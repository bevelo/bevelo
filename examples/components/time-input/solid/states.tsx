// The Solid port of components/time-input/react/states.tsx (time-input-states): the same
// props and visible behaviour, using @bevelo/solid.
import { TimeInput } from "@bevelo/solid";

/** disabled leaves the tab order; readOnly stays focusable but refuses writes. */
export function Example() {
  return (
    <div class="stack">
      <TimeInput label="Disabled" disabled defaultValue={{ hour: 8, minute: 0 }} />
      <TimeInput label="Read-only" readOnly defaultValue={{ hour: 8, minute: 0 }} />
    </div>
  );
}
