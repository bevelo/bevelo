// The Solid port of components/segmented-control/react/basic.tsx (segmented-control-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Field, FieldLabel, SegmentedControl } from "@bevelo/solid";
import type { SegmentedItem } from "@bevelo/core";

const views: readonly SegmentedItem[] = [
  { value: "list", label: "List" },
  { value: "grid", label: "Grid" },
  { value: "board", label: "Board" },
];

export function Example() {
  return (
    <Field>
      <FieldLabel>View</FieldLabel>
      <SegmentedControl defaultValue="list" items={views} indicator />
    </Field>
  );
}
