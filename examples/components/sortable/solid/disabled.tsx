// The Solid port of components/sortable/react/disabled.tsx (sortable-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Sortable } from "@bevelo/solid";
import type { SortableItem } from "@bevelo/core";

const rows: readonly SortableItem[] = [
  { id: "guide", label: "Write the guide" },
  { id: "tokens", label: "Review the tokens" },
  { id: "motion", label: "Tune the motion" },
  { id: "release", label: "Cut the release" },
];

/** Disabled: no tab stop, no drag; the rows stay in the rendered order. */
export function Example() {
  return <Sortable label="Locked order" items={rows} disabled />;
}
