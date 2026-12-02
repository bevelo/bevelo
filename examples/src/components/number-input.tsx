import { useState } from "react";
import { NumberInput } from "@bevelo/react";
import type { ComponentDoc } from "../types";

const show = (value: number | undefined): string => (value === undefined ? "no value" : String(value));

export const doc: ComponentDoc = {
  name: "number-input",
  title: "Number input",
  description:
    "A text field with spinbutton semantics and two step buttons. The browser's own number input is avoided because it hides its parsing, so the text the host sees and the number the host gets stay separate: typing is never reformatted, parsing happens at blur or Enter, and clamping and formatting happen there and on a step.",
  spec: "APG: Spinbutton",
  keyboard: [
    { keys: "ArrowUp / ArrowDown", does: "Step by one step; with Shift, by ten steps." },
    { keys: "PageUp / PageDown", does: "Step by ten steps in either direction." },
    { keys: "Home / End", does: "Jump to min or max, when that bound exists. Unbounded inputs ignore the key." },
    { keys: "Enter", does: "Commit the typed text: parse it, clamp it to the bounds and report it." },
  ],
  notes: [
    "Value is controlled when value is present and internal when it is not; defaultValue seeds the internal one. onValueChange reports undefined for \"no value\", which is what an emptied or unparseable field commits on blur.",
    "step buttons sit inside the component but are removed from the tab order (tabindex -1); the field is the only tab stop, and the buttons are disabled at a bound or while disabled or readOnly.",
    "precision is derived from the number of decimals in step unless the host passes it, so step 0.1 formats one decimal and repeated steps never render 0.30000000000000004.",
    "format and parse are a pair: format writes the committed value, parse reads typed text and returns undefined for \"no value\". parse runs on blur and Enter, never on every keystroke; a step settles from the numeric value instead.",
    "There is no id prop, so an external Label cannot point at the field; use label, which becomes aria-label. Use Input, or Field, when the visible label must be associated.",
    "disabled and readOnly both refuse steps and api writes; disabled also removes the field from the form, readOnly leaves the value submittable.",
  ],
  examples: [
    {
      id: "number-input-basic",
      title: "Basic, with bounds",
      description:
        "Arrows step within min and max, and the step buttons disable themselves at the ends. The reported value is shown below.",
      render() {
        const [value, setValue] = useState<number | undefined>(3);
        return (
          <div className="stack">
            <NumberInput
              label="Seats"
              defaultValue={3}
              min={1}
              max={8}
              onValueChange={setValue}
            />
            <p data-log className="muted">reported: {show(value)}</p>
          </div>
        );
      },
    },
    {
      id: "number-input-decimal",
      title: "Controlled, with decimals",
      description:
        "A controlled field with step 0.1: value only moves because the host writes it back, and precision follows the step.",
      render() {
        const [value, setValue] = useState<number | undefined>(0.5);
        return (
          <div className="stack">
            <NumberInput
              label="Opacity"
              value={value}
              step={0.1}
              min={0}
              max={1}
              onValueChange={setValue}
            />
            <p data-log className="muted">reported: {show(value)}</p>
          </div>
        );
      },
    },
    {
      id: "number-input-formatted",
      title: "Formatted with format and parse",
      description:
        "format writes a currency value and parse reads it back, so the field can show a symbol that a plain Number() would refuse.",
      render() {
        const [value, setValue] = useState<number | undefined>(12.5);
        return (
          <div className="stack">
            <NumberInput
              label="Price"
              value={value}
              step={0.25}
              min={0}
              format={(amount) => "GBP " + amount.toFixed(2)}
              parse={(text) => {
                const cleaned = text.replace(/[^0-9.-]/g, "");
                const parsed = Number(cleaned);
                return cleaned === "" || !Number.isFinite(parsed) ? undefined : parsed;
              }}
              onValueChange={setValue}
            />
            <p data-log className="muted">reported: {show(value)}</p>
          </div>
        );
      },
    },
    {
      id: "number-input-states",
      title: "Disabled and readOnly",
      description:
        "Both refuse steps, typing and api writes. disabled removes the field from the tab order and from a form; readOnly keeps it focusable and submittable.",
      render() {
        return (
          <div className="stack">
            <NumberInput label="Disabled quantity" defaultValue={5} disabled />
            <p className="muted">disabled: no focus, no steps.</p>
            <NumberInput label="Read-only tax rate" defaultValue={20} readOnly />
            <p className="muted">readOnly: focusable, value kept, still refuses steps.</p>
          </div>
        );
      },
    },
    {
      id: "number-input-empty",
      title: "Empty",
      description:
        "With no value the field starts empty, and clearing it reports undefined rather than zero, so the host can tell \"none entered\" from \"zero\".",
      render() {
        const [value, setValue] = useState<number | undefined>(undefined);
        return (
          <div className="stack">
            <NumberInput label="Optional width" min={0} onValueChange={setValue} />
            <p data-log className="muted">reported: {show(value)}</p>
          </div>
        );
      },
    },
  ],
};