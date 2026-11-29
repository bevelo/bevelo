import { useState } from "react";
import { DatePicker } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

// CivilDate is { year, month, day }; mirrored here so the examples do not import @ui-kit/date.
type DateValue = { year: number; month: number; day: number };

function iso(date: DateValue | undefined): string {
  if (date === undefined) {
    return "empty";
  }
  const month = String(date.month).padStart(2, "0");
  const day = String(date.day).padStart(2, "0");
  return date.year + "-" + month + "-" + day;
}

export const doc: ComponentDoc = {
  name: "date-picker",
  title: "Date picker",
  description:
    "A date field with an inline calendar panel. The field shares date-input's parsing helpers and the panel mounts the real calendar component, so the grid, its roving tabindex and its keyboard contract have one implementation rather than a copy.",
  keyboard: [
    {
      keys: "Space",
      does: "Opens the calendar panel from the field. The key is prevented so the page does not scroll.",
    },
    {
      keys: "Enter",
      does: "Commits the typed text and opens the calendar panel. An unparseable or out-of-range date is left in place and marked invalid.",
    },
    {
      keys: "Escape",
      does: "Closes an open panel from anywhere inside the picker and returns focus to the field.",
    },
    {
      keys: "ArrowLeft ArrowRight",
      does: "In the calendar grid, moves focus one day back or forward.",
    },
    {
      keys: "ArrowUp ArrowDown",
      does: "In the calendar grid, moves focus one week back or forward.",
    },
    {
      keys: "Home End",
      does: "In the calendar grid, moves focus to the start or end of the focused week.",
    },
    {
      keys: "PageUp PageDown",
      does: "In the calendar grid, moves focus one month back or forward, staying inside the month bounds.",
    },
    {
      keys: "Enter Space",
      does: "In the calendar grid, selects the focused day: the value is written, the panel closes and focus returns to the field.",
    },
  ],
  notes: [
    "The panel is inline, directly below the field, and is not portalled. It is a non-modal dialog (aria-modal=false) with no outside-press dismissal and no focus trap: the component only closes it on Escape, on a selected day, or because a host changed a controlled open.",
    "The field has no mouse or touch affordance that opens the panel: there is no toggle button and no click handler on the input. A mouse user can only open it by controlling open from the host, which the second example does.",
    "A present open makes the panel controlled, but unlike the collapsible and the combobox the component does not sync the prop into its machine, so a host-opened panel leaves the machine closed. Closing still reports onOpenChange, but the state graph is no longer the source of truth.",
    "There is no onInvalid callback here, although date-input has one: a typed date that cannot be parsed or falls outside min/max is kept in the field and marked aria-invalid, and the previous value stays in effect.",
    "The calendar is a real calendar instance mounted in the panel and updated with month, selection, bounds, locale, week start and today. isDateDisabled narrows the selectable days on top of min/max.",
    "label names both the field and the calendar panel; weekStartsOn is normalised into 0..6, so 7 means Sunday again. today is a prop and is never read from the clock.",
    "The value reported is a CivilDate and the field text is ISO; parseDate also accepts the locale's numeric order while typing. Selecting a day closes the panel and moves focus back to the field.",
  ],
  examples: [
    {
      id: "date-picker-basic",
      title: "Basic",
      description:
        "An uncontrolled picker with a starting date. Focus the field and press Space or Enter to open the calendar; Escape closes it again.",
      render() {
        const [last, setLast] = useState("2026-03-18");
        return (
          <div className="stack">
            <DatePicker
              label="Start date"
              defaultValue={{ year: 2026, month: 3, day: 18 }}
              onValueChange={(date) => setLast(iso(date))}
            />
            <p className="muted" data-log>
              reported: {last}
            </p>
          </div>
        );
      },
    },
    {
      id: "date-picker-controlled-panel",
      title: "Controlled panel",
      description:
        "open is the host's, so a button can open the calendar without the keyboard. Every request the field or Escape makes is reported through onOpenChange, and the host applies it.",
      render() {
        const [open, setOpen] = useState(false);
        const [last, setLast] = useState("no value yet");
        return (
          <div className="stack">
            <DatePicker
              label="Start date"
              today={{ year: 2026, month: 3, day: 15 }}
              open={open}
              onOpenChange={(next) => {
                setOpen(next);
                setLast("panel " + (next ? "opened" : "closed"));
              }}
              onValueChange={(date) => setLast("value: " + iso(date))}
            />
            <p className="muted" data-log>
              {last}
            </p>
            <button type="button" onClick={() => setOpen(true)}>
              Open calendar
            </button>
          </div>
        );
      },
    },
    {
      id: "date-picker-bounds",
      title: "Bounds and blocked days",
      description:
        "min and max bound the month and isDateDisabled blocks 24 to 26 December on top of them. Open the calendar to see the days that cannot be selected.",
      render() {
        const [last, setLast] = useState("2026-12-18");
        return (
          <div className="stack">
            <DatePicker
              label="Delivery date"
              defaultValue={{ year: 2026, month: 12, day: 18 }}
              min={{ year: 2026, month: 12, day: 1 }}
              max={{ year: 2026, month: 12, day: 31 }}
              today={{ year: 2026, month: 12, day: 15 }}
              isDateDisabled={(date) =>
                date.month === 12 && date.day >= 24 && date.day <= 26
              }
              onValueChange={(date) => setLast(iso(date))}
            />
            <p className="muted" data-log>
              reported: {last}
            </p>
          </div>
        );
      },
    },
    {
      id: "date-picker-locale",
      title: "Locale and week start",
      description:
        "locale selects the weekday names and the numeric order parseDate accepts; weekStartsOn=1 moves Monday to the first column. The field text is still ISO.",
      render() {
        return (
          <DatePicker
            label="Start date"
            locale="en-GB"
            weekStartsOn={1}
            defaultValue={{ year: 2026, month: 3, day: 18 }}
          />
        );
      },
    },
    {
      id: "date-picker-disabled",
      title: "Disabled",
      description:
        "A disabled picker renders a disabled field and refuses to open the calendar from the field, the calendar or the api. The value is still shown.",
      render() {
        return (
          <DatePicker
            label="Locked date"
            defaultValue={{ year: 2026, month: 3, day: 18 }}
            disabled
          />
        );
      },
    },
    {
      id: "date-picker-read-only",
      title: "Read-only",
      description:
        "A read-only picker keeps the field focusable and the panel openable, so a date can be read and compared, but neither typing nor a calendar press changes the value.",
      render() {
        return (
          <DatePicker
            label="Published date"
            defaultValue={{ year: 2026, month: 4, day: 9 }}
            readOnly
          />
        );
      },
    },
    {
      id: "date-picker-form",
      title: "In a form",
      description:
        "name puts a hidden input in the form carrying the value as ISO text, and required is passed through so the browser's own validation reports an empty field. Submit the form to see what a server would receive.",
      render() {
        const [submitted, setSubmitted] = useState("");
        return (
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              setSubmitted(String(data.get("start") ?? ""));
            }}
          >
            <DatePicker
              label="Start date"
              name="start"
              required
              defaultValue={{ year: 2026, month: 5, day: 12 }}
            />
            <div className="row">
              <button type="submit">Submit</button>
              <button type="reset">Reset</button>
              <p className="muted" data-log>
                start: {submitted === "" ? "(nothing submitted yet)" : submitted}
              </p>
            </div>
          </form>
        );
      },
    },
  ],
};
