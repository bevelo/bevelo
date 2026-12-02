// The Solid port of components/segmented-control/react/rtl.tsx (segmented-control-rtl): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { SegmentedControl } from "@bevelo/solid";
import type { SegmentedItem } from "@bevelo/core";

const sizes: readonly SegmentedItem[] = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

/** dir=rtl swaps the arrow pair; nothing else about the control changes. */
export function Example() {
  const [log, setLog] = createSignal("small");
  return (
    <div dir="rtl" class="stack">
      <SegmentedControl
        label="Size"
        defaultValue="small"
        items={sizes}
        onChange={setLog}
      />
      <p data-log>selected: {log()}</p>
    </div>
  );
}
