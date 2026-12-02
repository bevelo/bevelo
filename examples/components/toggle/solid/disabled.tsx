// The Solid port of components/toggle/react/disabled.tsx (toggle-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Toggle } from "@bevelo/solid";

/** disabled: shows the state it holds but leaves the tab order entirely. */
export function Example() {
  return (
    <div class="row">
      <Toggle label="Locked on" defaultPressed disabled />
      <Toggle label="Locked off" disabled />
    </div>
  );
}
