import { useState } from "react";
import { Select } from "@bevelo/react";
import type { ComponentDoc } from "../types";

interface Option {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

const sizes: Option[] = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

const toppings: Option[] = [
  { value: "cheese", label: "Cheese" },
  { value: "mushroom", label: "Mushroom" },
  { value: "olive", label: "Olive" },
  { value: "pepper", label: "Pepper" },
  { value: "anchovy", label: "Anchovy (out of stock)", disabled: true },
];

const produce: Option[] = [
  { value: "apple", label: "Apple", group: "Fruit" },
  { value: "pear", label: "Pear", group: "Fruit" },
  { value: "carrot", label: "Carrot", group: "Vegetables" },
  { value: "leek", label: "Leek", group: "Vegetables" },
];

export const doc: ComponentDoc = {
  name: "select",
  title: "Select",
  description:
    "A trigger button and a listbox in a positioned panel: one choice, or several when multiple is set. Focus stays on the trigger and the active row is named with aria-activedescendant, which is the select-only combobox pattern rather than a nested listbox.",
  spec: "APG: Combobox (select-only)",
  keyboard: [
    { keys: "Enter / Space", does: "Opens the panel when closed; chooses the active row and closes in single mode, toggles it and keeps the panel open in multiple mode." },
    {
      keys: "ArrowDown / ArrowUp",
      does: "While closed, opens the panel on the first (Down) or last (Up) enabled row; while open, moves the active row.",
    },
    { keys: "Home / End", does: "While open, moves the active row to the first or last enabled row; while closed they do nothing." },
    { keys: "Escape", does: "Closes the panel and leaves focus on the trigger." },
    { keys: "Tab", does: "Closes the panel and lets focus move on, without putting it back on the trigger." },
  ],
  notes: [
    "value makes the selection controlled and defaultValue only seeds it. A controlled value of undefined means 'uncontrolled', so a controlled select cannot represent an empty selection: clearing it hands control back to the component.",
    "Focus never enters the panel: the trigger keeps it, aria-activedescendant names the active option, and the listbox itself is tabindex=-1.",
    "The panel is portalled and fixed-positioned next to the trigger by the positioning engine; a host styles [data-select-panel], and the rows carry data-state, data-active and data-selected.",
    "clearable renders a × inside the trigger with tabindex=-1. It is pointer-only: there is no key that clears the selection.",
    "The trigger names the listbox with aria-controls even while the panel is closed, when that id does not exist in the document.",
    "In multiple mode the trigger shows the chosen labels joined with commas, and data-value joins the values with spaces on the root, trigger and listbox.",
  ],
  examples: [
    {
      id: "select-basic",
      title: "Single choice",
      description:
        "An uncontrolled select with a default and a clear button. The most recent selection or panel event is reported below.",
      render() {
        const [log, setLog] = useState("medium selected");
        return (
          <div className="stack">
            <Select
              label="Size"
              options={sizes}
              defaultValue="medium"
              clearable
              onValueChange={(value) => setLog("value: " + (value === undefined ? "cleared" : String(value)))}
              onOpenChange={(open) => setLog(open ? "panel opened" : "panel closed")}
              onClear={() => setLog("cleared through the ×")}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "select-controlled",
      title: "Controlled",
      description:
        "The host owns value and applies what onValueChange reports. Refusing the report leaves the trigger showing the old choice, which is what controlled means here.",
      render() {
        // `null` is "controlled and empty", which is different from `undefined`
        // (uncontrolled) — the distinction the select's value prop is built on.
        const [value, setValue] = useState<string | string[] | null>("small");
        return (
          <div className="stack">
            <Select
              label="Controlled size"
              options={sizes}
              value={value}
              onValueChange={(next) => setValue(next ?? null)}
            />
            <p data-log>value: {value === null ? "nothing selected" : String(value)}</p>
          </div>
        );
      },
    },
    {
      id: "select-multiple",
      title: "Multiple",
      description:
        "multiple allows more than one row. Enter, Space and clicks toggle the active row and leave the panel open, because a panel that closed on every choice could not express a second one.",
      render() {
        const [log, setLog] = useState("nothing chosen");
        return (
          <div className="stack">
            <Select
              label="Toppings"
              multiple
              options={toppings}
              placeholder="Choose toppings"
              onValueChange={(value) =>
                setLog(Array.isArray(value) && value.length > 0 ? value.join(", ") : "nothing chosen")
              }
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "select-groups",
      title: "Grouped and disabled rows",
      description:
        "Options that share a group are wrapped in one labelled group, and a disabled row is rendered and announced but cannot be chosen or reached with the arrows.",
      render() {
        const [log, setLog] = useState("nothing chosen");
        return (
          <div className="stack">
            <Select
              label="Produce"
              options={produce}
              placeholder="Pick one"
              placement="bottom-start"
              onValueChange={(value) => setLog(value === undefined ? "nothing chosen" : String(value))}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "select-disabled",
      title: "Disabled",
      description:
        "disabled removes the tab stop, refuses every key and click, and closes the panel if the prop arrives while it is open.",
      render() {
        return <Select label="Size" options={sizes} defaultValue="large" disabled />;
      },
    },
  ],
};
