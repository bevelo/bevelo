// The Solid port of components/collapsible/react/basic.tsx (collapsible-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Collapsible } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const body: Child[] = ["Orders placed before 15:00 ship the same working day."];

/** Uncontrolled: the trigger owns open, the panel is description content. */
export function Example() {
  return <Collapsible label="Shipping details" children={body} />;
}
