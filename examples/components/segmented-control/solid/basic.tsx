// The Solid port of components/segmented-control/react/basic.tsx (segmented-control-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { SegmentedControl } from "@bevelo/solid";
import type { SegmentedItem } from "@bevelo/core";

const items: readonly SegmentedItem[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

/** Uncontrolled: arrows move the selection, every change is reported. */
export function Example() {
  const [log, setLog] = createSignal("week");
  return (
    <div class="stack">
      <SegmentedControl label="Range" defaultValue="week" items={items} onChange={setLog} />
      <p data-log>selected: {log()}</p>
    </div>
  );
}
