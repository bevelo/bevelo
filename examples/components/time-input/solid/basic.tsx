// The Solid port of components/time-input/react/basic.tsx (time-input-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { TimeInput } from "@bevelo/solid";
import type { TimeValue } from "@bevelo/core";

function format(value: TimeValue | undefined): string {
  if (value === undefined) {
    return "nothing";
  }
  return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
}

/** Uncontrolled: the spinbuttons keep the time and report each committed change. */
export function Example() {
  const [log, setLog] = createSignal("no change yet");
  return (
    <div class="stack">
      <TimeInput
        label="Starts at"
        defaultValue={{ hour: 9, minute: 30 }}
        onChange={(value) => setLog(format(value))}
      />
      <p data-log>reported: {log()}</p>
    </div>
  );
}
