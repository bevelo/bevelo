// The Solid port of components/collapsible/react/open.tsx (collapsible-open): the same
// props and visible behaviour, using @bevelo/solid.
import { Collapsible } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const body: Child[] = [
  "1.4: keyboard table for every disclosure.",
  "1.3: ids are stable for the life of the instance.",
];

/** defaultOpen + id: the panel mounts at first render with stable ids. */
export function Example() {
  return <Collapsible id="release-notes" defaultOpen label="Release notes" children={body} />;
}
