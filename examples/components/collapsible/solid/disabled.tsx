// The Solid port of components/collapsible/react/disabled.tsx (collapsible-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Collapsible } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const closed: Child[] = ["This content cannot be revealed from the trigger."];
const locked: Child[] = ["Already open, and the trigger cannot close it."];

/** disabled refuses the transition; an already-open panel stays open. */
export function Example() {
  return (
    <div class="stack">
      <Collapsible label="Unavailable section" disabled children={closed} />
      <Collapsible label="Locked open section" defaultOpen disabled children={locked} />
    </div>
  );
}
