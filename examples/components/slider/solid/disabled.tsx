// The Solid port of components/slider/react/disabled.tsx (slider-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Slider } from "@bevelo/solid";

/** disabled keeps the thumb, leaves the tab order and refuses input. */
export function Example() {
  return <Slider label="Volume" defaultValue={40} disabled />;
}
