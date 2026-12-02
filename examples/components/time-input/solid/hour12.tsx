// The Solid port of components/time-input/react/hour12.tsx (time-input-hour12): the same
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

/** hour12 is presentation only; the reported value stays 0 to 23. */
export function Example() {
  const [log, setLog] = createSignal("14:05");
  return (
    <div class="stack">
      <TimeInput
        label="Reminder"
        hour12
        minuteStep={5}
        defaultValue={{ hour: 14, minute: 5 }}
        onChange={(value) => setLog(format(value))}
      />
      <p data-log>reported: {log()}</p>
    </div>
  );
}
