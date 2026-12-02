// The Solid port of components/date-picker/react/basic.tsx (date-picker-basic): the same
// composition (field, trigger, hint, and a panel built from the calendar parts), using @bevelo/solid.
import { createSignal } from "solid-js";
import {
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  DatePicker,
  DatePickerContent,
  DatePickerHint,
  DatePickerInput,
  DatePickerTrigger,
} from "@bevelo/solid";

export function Example() {
  const [last, setLast] = createSignal("2026-10-16");
  return (
    <div class="stack">
      <DatePicker defaultValue="2026-10-16" onChange={(value: string | null) => setLast(value ?? "nothing selected")}>
        <div data-slot="row">
          <DatePickerInput aria-label="Due date" />
          <DatePickerTrigger data-variant="ghost">
            <span aria-hidden="true">▦</span>
          </DatePickerTrigger>
        </div>
        <DatePickerHint />
        <DatePickerContent>
          <div data-slot="row">
            <CalendarPrevious data-variant="ghost">
              <span aria-hidden="true">‹</span>
            </CalendarPrevious>
            <CalendarHeading />
            <CalendarNext data-variant="ghost">
              <span aria-hidden="true">›</span>
            </CalendarNext>
          </div>
          <CalendarGrid>
            <CalendarWeekdays>{(index) => <CalendarWeekday index={index} />}</CalendarWeekdays>
            <CalendarWeeks>{(cell) => <CalendarDay value={cell.date} />}</CalendarWeeks>
          </CalendarGrid>
        </DatePickerContent>
      </DatePicker>
      <p class="muted" data-log>
        reported: {last()}
      </p>
    </div>
  );
}
