// The Solid port of components/time-input/react/single-field.tsx (time-input-single-field): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { TimeInput } from "@bevelo/solid";
import type { TimeValue } from "@bevelo/core";

function format(value: TimeValue | undefined): string {
  if (value === undefined) {
    return "no time";
  }
  return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
}

/** One field parses H:MM; plain arrows step minutes, Shift+Arrow steps the hour. */
export function Example() {
  const [log, setLog] = createSignal("no change yet");
  return (
    <div class="stack">
      <TimeInput
        label="Doors open"
        singleField
        minuteStep={15}
        defaultValue={{ hour: 9, minute: 0 }}
        onChange={(value) => setLog(format(value))}
      />
      <p data-log>reported: {log()}</p>
      <p class="muted">
        Type nonsense and press Enter: the text settles back to the time already in effect.
      </p>
    </div>
  );
}
