// The Solid port of components/date-picker/react/basic.tsx (date-picker-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { DatePicker } from "@bevelo/solid";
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

/** Uncontrolled: the panel and the field share the picker's own date. */
export function Example() {
  const [last, setLast] = createSignal("2026-03-18");
  return (
    <div class="stack">
      <DatePicker
        label="Start date"
        defaultValue={{ year: 2026, month: 3, day: 18 }}
        onChange={(date) => setLast(iso(date))}
      />
      <p class="muted" data-log>reported: {last()}</p>
    </div>
  );
}
