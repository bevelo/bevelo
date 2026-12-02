// The Solid port of components/segmented-control/react/disabled.tsx (segmented-control-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { SegmentedControl } from "@bevelo/solid";
import type { SegmentedItem } from "@bevelo/core";

const all: readonly SegmentedItem[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];
const partial: readonly SegmentedItem[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week (unavailable)", disabled: true },
  { value: "month", label: "Month" },
];

/** Root disabled removes the tab stop; an item disabled is skipped. */
export function Example() {
  return (
    <div class="stack">
      <SegmentedControl label="Disabled control" disabled defaultValue="week" items={all} />
      <SegmentedControl label="Partially available" defaultValue="day" items={partial} />
    </div>
  );
}
