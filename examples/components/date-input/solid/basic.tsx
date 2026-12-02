// The Solid port of components/date-input/react/basic.tsx (date-input-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { DateInput } from "@bevelo/solid";
/** A civil date: the shape the calendar and the date fields take. */
interface CivilDate {
  year: number;
  month: number;
  day: number;
}

function iso(date: CivilDate | undefined): string {
  if (date === undefined) {
    return "nothing selected";
  }
  const month = String(date.month).padStart(2, "0");
  const day = String(date.day).padStart(2, "0");
  return date.year + "-" + month + "-" + day;
}

/** Uncontrolled: the field keeps its date, the report is the parsed value. */
export function Example() {
  const [last, setLast] = createSignal("2026-03-18");
  return (
    <div class="stack">
      <DateInput
        label="Start date"
        defaultValue={{ year: 2026, month: 3, day: 18 }}
        onChange={(date) => setLast(iso(date))}
      />
      <p class="muted" data-log>reported: {last()}</p>
    </div>
  );
}
