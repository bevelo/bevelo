// The Solid port of components/segmented-control/react/controlled.tsx (segmented-control-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Button, SegmentedControl } from "@bevelo/solid";
import type { SegmentedItem } from "@bevelo/core";

const items: readonly SegmentedItem[] = [
  { value: "hour", label: "Hour" },
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
];

/** Controlled: a host Button resets the selection the control reports. */
export function Example() {
  const [value, setValue] = createSignal("day");
  return (
    <div class="stack">
      <SegmentedControl
        label="Granularity"
        value={value()}
        items={items}
        onChange={setValue}
      />
      <div class="row">
        <Button label="Reset to day" onClick={() => setValue("day")} />
        <span class="muted">value: {value()}</span>
      </div>
    </div>
  );
}
