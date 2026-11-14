import { useState } from "react";
import { TimeInput } from "@ui-kit/react";
import type { TimeValue } from "@ui-kit/core";
import type { ComponentDoc } from "../types";

const format = (value: TimeValue | undefined): string => {
  if (value === undefined) {
    return "no time";
  }
  return `${String(value.hour).padStart(2, "0")}:${String(value.minute).padStart(2, "0")}`;
};

export const doc: ComponentDoc = {
  name: "time-input",
  title: "Time input",
  description:
    "Two spinbuttons for a wall-clock time, or one field that spells it as H:MM. It keeps the text the user is typing and reports a time only when both fields parse, so a half-typed hour is never rewritten under the caret.",
  keyboard: [
    {
      keys: "ArrowUp ArrowDown",
      does: "Steps the focused field. On a spinbutton the hour or minute steps, in the single field the minutes do; hours wrap 23 to 0 and minutes wrap 59 to 0.",
    },
    {
      keys: "Shift ArrowUp ArrowDown",
      does: "In the single field only, steps the hour instead of the minute.",
    },
    {
      keys: "Enter",
      does: "Commits the typed text, clamping whatever is half-typed into range. Leaving the field does the same.",
    },
  ],
  notes: [
    "The value is { hour, minute } in 24-hour form, with no date and no seconds; nothing is initialised from the clock, so an absent value is two empty fields.",
    "hour12 changes presentation only: the fields show 1 to 12 with an AM/PM value text while the reported value stays 0 to 23. The AM/PM period comes from the value already in effect, not from the text being typed, so typing 12 does not flip it.",
    "minuteStep is 1, 5 or 15; any other number is treated as 1. It is exposed as data-step so the stylesheet can tell the difference.",
    "Nothing is reported while a field is unparseable. Blur or Enter then settles the text: an empty pair reports undefined, and out-of-range text is clamped rather than refused.",
    "readOnly keeps the fields focusable and selectable while refusing every write, including the arrow keys. disabled removes them from the tab order as well.",
    "label is written as aria-label on the group (or on the single field) and is never rendered, so a visible label is the host's markup.",
  ],
  examples: [
    {
      id: "time-input-basic",
      title: "Basic",
      description:
        "An uncontrolled time pair with a starting value. Each field steps with the arrows and reports once both halves parse, which is when a complete time exists.",
      render() {
        const [log, setLog] = useState("no change yet");
        return (
          <div className="stack">
            <TimeInput
              label="Starts at"
              defaultValue={{ hour: 9, minute: 30 }}
              onValueChange={(value) => setLog(format(value))}
            />
            <p data-log>reported: {log}</p>
          </div>
        );
      },
    },
    {
      id: "time-input-hour12",
      title: "12-hour clock",
      description:
        "hour12 is presentation: the fields show 1 to 12 with an AM/PM value text while the reported value stays 24-hour. minuteStep=5 makes the minute field step in fives.",
      render() {
        const [log, setLog] = useState("14:05");
        return (
          <div className="stack">
            <TimeInput
              label="Reminder"
              hour12
              minuteStep={5}
              defaultValue={{ hour: 14, minute: 5 }}
              onValueChange={(value) => setLog(format(value))}
            />
            <p data-log>reported: {log}</p>
          </div>
        );
      },
    },
    {
      id: "time-input-single-field",
      title: "Single field",
      description:
        "singleField renders one text field that parses H:MM with an optional AM/PM suffix. Plain arrows step the minutes and Shift+Arrow steps the hour, which is the reverse of what the two-field layout suggests.",
      render() {
        const [log, setLog] = useState("no change yet");
        return (
          <div className="stack">
            <TimeInput
              label="Doors open"
              singleField
              minuteStep={15}
              defaultValue={{ hour: 9, minute: 0 }}
              onValueChange={(value) => setLog(format(value))}
            />
            <p data-log>reported: {log}</p>
            <p className="muted">
              Type nonsense and press Enter: the text settles back to the time already in effect.
            </p>
          </div>
        );
      },
    },
    {
      id: "time-input-controlled",
      title: "Controlled",
      description:
        "The host owns the time: every complete edit is reported, and the button below sets a time from outside the field, which the fields then render.",
      render() {
        const [value, setValue] = useState<TimeValue | undefined>({ hour: 7, minute: 45 });
        return (
          <div className="stack">
            <TimeInput label="Stand-up" value={value} minuteStep={15} onValueChange={setValue} />
            <p data-log>host value: {format(value)}</p>
            <button type="button" onClick={() => setValue({ hour: 16, minute: 20 })}>
              Set 16:20 from the host
            </button>
          </div>
        );
      },
    },
    {
      id: "time-input-states",
      title: "Disabled and read-only",
      description:
        "disabled takes both fields out of the tab order; readOnly leaves them focusable and selectable but refuses every write, including the arrow keys.",
      render() {
        return (
          <div className="stack">
            <TimeInput label="Disabled" disabled defaultValue={{ hour: 8, minute: 0 }} />
            <TimeInput label="Read-only" readOnly defaultValue={{ hour: 8, minute: 0 }} />
          </div>
        );
      },
    },
  ],
};
