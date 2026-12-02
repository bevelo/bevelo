// The Solid port of components/switch/react/disabled.tsx (switch-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Switch } from "@bevelo/solid";

/** disabled keeps aria-disabled and aria-checked but leaves the tab order. */
export function Example() {
  return (
    <div class="stack">
      <div class="row">
        <Switch label="Off, disabled" disabled />
        <Switch label="On, disabled" defaultChecked disabled />
      </div>
      <p class="muted">Press either switch: the press is refused before the state changes.</p>
    </div>
  );
}
