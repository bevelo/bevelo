// The Solid port of components/button/react/disabled.tsx (button-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Button } from "@bevelo/solid";

/** The first leaves the tab order; the second stays reachable, aria-disabled. */
export function Example() {
  return (
    <div class="row">
      <Button label="Submit" disabled />
      <Button label="Why not?" disabled focusableWhenDisabled />
    </div>
  );
}
