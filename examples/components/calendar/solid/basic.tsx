// The Solid port of components/calendar/react/basic.tsx (calendar-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Calendar } from "@bevelo/solid";
/** A civil date: the shape the calendar and the date fields take. */
interface CivilDate {
  year: number;
  month: number;
  day: number;
}

function iso(date: CivilDate): string {
  const month = String(date.month).padStart(2, "0");
  const day = String(date.day).padStart(2, "0");
  return date.year + "-" + month + "-" + day;
}

/** month and today are values, never the clock; the host owns the selection. */
export function Example() {
  const [selected, setSelected] = createSignal<CivilDate>({ year: 2024, month: 2, day: 14 });
  return (
    <div class="stack">
      <Calendar
        month={{ year: 2024, month: 2, day: 1 }}
        today={{ year: 2024, month: 2, day: 14 }}
        selected={selected()}
        onSelect={setSelected}
      />
      <p data-log>selected: {iso(selected())}</p>
    </div>
  );
}
