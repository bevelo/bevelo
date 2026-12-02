import { useState } from "react";
import { Calendar } from "@bevelo/react";
import type { ComponentDoc } from "../types";

type Day = { year: number; month: number; day: number };

/** Adds months to a civil date without touching a clock or a time zone. */
function shiftMonth(date: Day, delta: number): Day {
  const index = date.year * 12 + (date.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1, day: 1 };
}

function iso(date: Day): string {
  return (
    String(date.year) + "-" + String(date.month).padStart(2, "0") + "-" + String(date.day).padStart(2, "0")
  );
}

export const doc: ComponentDoc = {
  name: "calendar",
  title: "Calendar",
  description:
    "A month grid with one roving tab stop. The calendar owns which day has focus and nothing else: month, today and the selection arrive as props and a choice leaves through onSelect.",
  spec: "APG: Grid pattern (calendar)",
  keyboard: [
    {
      keys: "ArrowLeft",
      does: "Moves focus one day back, clamped to the visible grid.",
    },
    {
      keys: "ArrowRight",
      does: "Moves focus one day forward, clamped to the visible grid.",
    },
    {
      keys: "ArrowUp",
      does: "Moves focus one week back.",
    },
    {
      keys: "ArrowDown",
      does: "Moves focus one week forward.",
    },
    {
      keys: "Home",
      does: "Moves focus to the first day of the focused week, aligned to weekStartsOn.",
    },
    {
      keys: "End",
      does: "Moves focus to the last day of the focused week.",
    },
    {
      keys: "PageUp",
      does: "Moves focus one month back, as far as the visible grid allows; the displayed month does not change.",
    },
    {
      keys: "PageDown",
      does: "Moves focus one month forward, as far as the visible grid allows.",
    },
    {
      keys: "Enter",
      does: "Selects the focused day and reports it through onSelect.",
    },
    {
      keys: "Space",
      does: "Selects the focused day, like Enter.",
    },
  ],
  notes: [
    "The calendar reads no clock. month wins, then defaultMonth, then today, and today defaults to 1970-01-01, which makes a missing today obvious in the rendered grid.",
    "month, selected and today are props; onSelect reports a choice without storing it. A calendar that kept its own month would hold a second copy that disagrees with the host. defaultMonth is the uncontrolled starting point and is read once, at setup.",
    "fixedWeeks pads every month to six rows by continuing the date sequence into the next month, so paging does not change the calendar's height. The padding days are marked as outside days and cannot be selected unless showOutsideDays allows it.",
    "disabled removes every tab stop and marks the grid aria-disabled; readOnly keeps the roving tab stop so the grid can still be read with the keyboard, and refuses only the selection.",
    "PageUp and PageDown move focus inside the rendered grid and stop at its edge; only the host changes month. With showOutsideDays false the edge is the month itself.",
    "Days marked by isDateDisabled still receive arrow focus and can become the tab stop; they only refuse to be chosen. Pointer clicks and Enter/Space on them report nothing.",
    "Arrow keys ignore writing direction: ArrowLeft is always the previous day, so a right-to-left layout is not mirrored.",
    "showOutsideDays true lets focus and selection move into an adjacent month's days while the displayed month stays put.",
    "weekStartsOn is wrapped into 0 through 6, so 7 is Sunday again and negatives wrap; locale only names the weekday columns.",
    "The grid is a role=grid with role=row and role=gridcell cells and one tabindex=0 day; the host stylesheet owns its look.",
  ],
  examples: [
    {
      id: "calendar-basic",
      title: "Basic selection",
      description:
        "February 2024 with today fixed in the middle of the month. Moving with the arrows and pressing Enter updates the selection; the log shows the date the host was handed.",
      render() {
        const [month, setMonth] = useState<Day>({ year: 2024, month: 2, day: 1 });
        const [selected, setSelected] = useState<Day>({ year: 2024, month: 2, day: 14 });
        return (
          <div className="stack">
            <Calendar
              month={month}
              today={{ year: 2024, month: 2, day: 14 }}
              selected={selected}
              header
              onMonthChange={setMonth}
              onSelect={setSelected}
            />
            <p data-log>selected: {iso(selected)}</p>
          </div>
        );
      },
    },
    {
      id: "calendar-disabled-dates",
      title: "Blocked dates",
      description:
        "isDateDisabled closes 10 to 16 February, so those cells are marked but cannot be chosen; clicking one leaves the selection and the log untouched.",
      render() {
        const [selected, setSelected] = useState<Day>({ year: 2024, month: 2, day: 5 });
        return (
          <div className="stack">
            <Calendar
              month={{ year: 2024, month: 2, day: 1 }}
              today={{ year: 2024, month: 2, day: 5 }}
              selected={selected}
              isDateDisabled={(date) => date.day >= 10 && date.day <= 16}
              onSelect={setSelected}
            />
            <p data-log>selected: {iso(selected)}</p>
          </div>
        );
      },
    },
    {
      id: "calendar-week-start",
      title: "Monday first, clipped grid",
      description:
        "weekStartsOn 1 puts Monday in the first column, locale en-GB names the columns, and showOutsideDays false clips the rows to February so the grid edges are the month edges.",
      render() {
        return (
          <Calendar
            month={{ year: 2024, month: 3, day: 1 }}
            today={{ year: 2024, month: 3, day: 20 }}
            weekStartsOn={1}
            locale="en-GB"
            showOutsideDays={false}
            label="March 2024"
          />
        );
      },
    },
    {
      id: "calendar-host-month",
      title: "The host owns the month",
      description:
        "The two buttons move month in host state. Arrow keys and PageUp/PageDown move only focus, so the grid cannot leave March until the host changes the month.",
      render() {
        const [month, setMonth] = useState<Day>({ year: 2024, month: 3, day: 1 });
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setMonth((current) => shiftMonth(current, -1))}>
                Previous month
              </button>
              <button type="button" onClick={() => setMonth((current) => shiftMonth(current, 1))}>
                Next month
              </button>
              <p data-log>showing {iso(month).slice(0, 7)}</p>
            </div>
            <Calendar
              month={month}
              today={{ year: 2024, month: 3, day: 20 }}
              label="Booking month"
            />
          </div>
        );
      },
    },
    {
      id: "calendar-default-month",
      title: "Opens on a chosen month",
      description:
        "defaultMonth is the month an uncontrolled calendar starts on. The host does not steer it, so it can be any month without a second piece of state.",
      render() {
        return (
          <div className="stack">
            <Calendar defaultMonth={{ year: 2024, month: 9, day: 1 }} today={{ year: 2024, month: 1, day: 5 }} header />
            <p className="muted" data-log>
              no host month state: the calendar opened itself
            </p>
          </div>
        );
      },
    },
    {
      id: "calendar-fixed-weeks",
      title: "Six rows, always",
      description:
        "fixedWeeks pads a five-week month to six rows, so paging from one month to the next does not change the calendar's height and the content under it stops jumping.",
      render() {
        const [month, setMonth] = useState<Day>({ year: 2024, month: 2, day: 1 });
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setMonth((current) => shiftMonth(current, -1))}>
                Previous month
              </button>
              <button type="button" onClick={() => setMonth((current) => shiftMonth(current, 1))}>
                Next month
              </button>
              <p data-log>{iso(month).slice(0, 7)}</p>
            </div>
            <Calendar month={month} today={{ year: 2024, month: 1, day: 5 }} fixedWeeks label="Pinned grid" />
          </div>
        );
      },
    },
    {
      id: "calendar-read-only",
      title: "Read-only",
      description:
        "A read-only calendar keeps its roving tab stop, so a keyboard user can still walk the grid and read the dates, but no selection is reported.",
      render() {
        return (
          <div className="stack">
            <Calendar
              month={{ year: 2024, month: 3, day: 1 }}
              selected={{ year: 2024, month: 3, day: 14 }}
              today={{ year: 2024, month: 3, day: 20 }}
              readOnly
              label="Published schedule"
            />
            <p className="muted">arrow keys move, Enter and click report nothing</p>
          </div>
        );
      },
    },
    {
      id: "calendar-disabled",
      title: "Disabled",
      description:
        "A disabled calendar takes no tab stop at all, so it is skipped by the keyboard and announced as unavailable. The grid is still drawn rather than collapsing its space.",
      render() {
        return (
          <div className="stack">
            <Calendar
              month={{ year: 2024, month: 3, day: 1 }}
              today={{ year: 2024, month: 3, day: 20 }}
              disabled
              label="Unavailable month"
            />
          </div>
        );
      },
    },
  ],
};
