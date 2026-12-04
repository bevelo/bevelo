// The Solid port of components/meter/react/basic.tsx (meter-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Meter } from "@bevelo/solid";

export function Example() {
  return <Meter value={68} label="Storage used" />;
}
