// The Solid port of components/time-input/react/controlled.tsx (time-input-controlled): the same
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

/** The host owns the time; the fields render whatever the host writes. */
export function Example() {
  const [value, setValue] = createSignal<TimeValue | undefined>({ hour: 7, minute: 45 });
  return (
    <div class="stack">
      <TimeInput
        label="Stand-up"
        value={value()}
        minuteStep={15}
        onChange={setValue}
      />
      <p data-log>host value: {format(value())}</p>
      <button type="button" onClick={() => setValue({ hour: 16, minute: 20 })}>
        Set 16:20 from the host
      </button>
    </div>
  );
}
