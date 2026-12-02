// The Solid port of components/checkbox/react/disabled.tsx (checkbox-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Checkbox } from "@bevelo/solid";

/** A checked disabled box keeps its state; both leave the tab order. */
export function Example() {
  return (
    <div class="stack">
      <Checkbox label="Unavailable option" disabled />
      <Checkbox label="Already agreed" defaultChecked disabled />
    </div>
  );
}
