import { useState } from "react";
import { DateInput } from "@bevelo/react";
import type { ComponentDoc } from "../types";

// CivilDate is { year, month, day }; mirrored here so the examples do not import @bevelo/date.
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
  name: "date-input",
  title: "Date input",
  description:
    "A text field that speaks ISO dates, with arrows to step a day or a week and an optional button that asks the host to open a picker. It parses on commit rather than while typing, so a half-typed date stays editable instead of being normalised under the caret.",
  keyboard: [
    {
      keys: "ArrowUp",
      does: "Steps one day forward, clamped to min and max; with Shift, one week. An empty field steps from the today prop, never the host clock.",
    },
    {
      keys: "ArrowDown",
      does: "Steps one day back, clamped to min and max; with Shift, one week.",
    },
    {
      keys: "Enter",
      does: "Commits the text: parses it, normalises it to ISO and reports onValueChange. Empty text clears the value; text that cannot be parsed is reported through onInvalid and left in place.",
    },
    {
      keys: "Tab",
      does: "Moves focus away; the field commits on blur, so a typed date is not lost by tabbing out.",
    },
    {
      keys: "Enter Space",
      does: "Activates the picker button, which only reports onOpenPicker. The field itself does not open a panel.",
    },
  ],
  notes: [
    "The panel is not part of this component. pickable renders a button whose only job is to call onOpenPicker; the overlay, the month and the grid belong to the picker, which can receive the field's value through onValueChange.",
    "The text is raw until a commit. An unparseable or out-of-range string is reported through onInvalid, kept in the field and marked aria-invalid; it is never silently corrected.",
    "A present value makes the field controlled. onValueChange fires on a commit — Enter, blur, or an arrow step — so typing alone does not reach the host; an unchanged date does not rewrite the text, which keeps the caret where the user left it.",
    "The value the host receives is a CivilDate, never a Date. The text shown is ISO (formatISODate) and parseDate accepts ISO as well as the locale's numeric order, which is what the locale prop selects.",
    "readOnly stops commits and arrow stepping but keeps the field focusable, selectable and pickable: the picker button still reports onOpenPicker. disabled removes the field and the picker button from the tab order and stops both.",
    "label is an aria-label; the component renders no visible label text of its own.",
  ],
  examples: [
    {
      id: "date-input-basic",
      title: "Basic",
      description:
        "An uncontrolled field with a starting date. Step it with the arrows or type an ISO date and press Enter; onValueChange reports the committed value.",
      render() {
        const [last, setLast] = useState("2026-03-18");
        return (
          <div className="stack">
            <DateInput
              label="Start date"
              defaultValue={{ year: 2026, month: 3, day: 18 }}
              pickable={false}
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
      id: "date-input-controlled",
      title: "Controlled",
      description:
        "value is the host's date and onValueChange writes it back. The clear button sets value to undefined, which the field applies as empty text.",
      render() {
        const [date, setDate] = useState<DateValue | undefined>({
          year: 2026,
          month: 3,
          day: 18,
        });
        return (
          <div className="stack">
            <DateInput label="Start date" value={date} pickable={false} onValueChange={setDate} />
            <p className="muted" data-log>
              value: {iso(date)}
            </p>
            <button type="button" onClick={() => setDate(undefined)}>
              Clear from the host
            </button>
          </div>
        );
      },
    },
    {
      id: "date-input-bounds",
      title: "Bounds and invalid text",
      description:
        "min and max allow 10 to 20 March 2026 and today is inside them. Typing 2026-03-25 and pressing Enter reports the raw text through onInvalid and marks the field invalid instead of committing it.",
      render() {
        const [last, setLast] = useState("nothing reported");
        return (
          <div className="stack">
            <DateInput
              label="Booking date"
              min={{ year: 2026, month: 3, day: 10 }}
              max={{ year: 2026, month: 3, day: 20 }}
              today={{ year: 2026, month: 3, day: 15 }}
              pickable={false}
              onValueChange={(date) => setLast("value: " + iso(date))}
              onInvalid={(text) => setLast('invalid: "' + text + '"')}
            />
            <p className="muted" data-log>
              {last}
            </p>
          </div>
        );
      },
    },
    {
      id: "date-input-disabled",
      title: "Disabled and read-only",
      description:
        "disabled removes the field from the tab order and stops every path. readOnly keeps it focusable and selectable but refuses commits and arrow stepping.",
      render() {
        return (
          <div className="stack">
            <p className="muted">disabled</p>
            <DateInput label="Locked date" defaultValue={{ year: 2026, month: 3, day: 18 }} pickable={false} disabled />
            <p className="muted">readOnly</p>
            <DateInput
              label="Reference date"
              defaultValue={{ year: 2026, month: 3, day: 18 }}
              pickable={false}
              readOnly
            />
          </div>
        );
      },
    },
    {
      id: "date-input-picker",
      title: "Picker affordance",
      description:
        "The first field renders the picker button and reports its press; the second sets pickable={false}, so no button is rendered and the field is driven by typing and the arrow keys only.",
      render() {
        const [last, setLast] = useState("no picker requested");
        return (
          <div className="stack">
            <DateInput
              label="Departure"
              defaultValue={{ year: 2026, month: 3, day: 18 }}
              onOpenPicker={() => setLast("picker requested for Departure")}
            />
            <p className="muted">pickable=false</p>
            <DateInput label="Arrival" pickable={false} />
            <p className="muted" data-log>
              {last}
            </p>
          </div>
        );
      },
    },
  ],
};
