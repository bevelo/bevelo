import { useState } from "react";
import { Combobox } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "combobox",
  title: "Combobox",
  description:
    "A text input that filters a listbox in a positioned, portalled panel. Focus stays in the input and the active row is published through aria-activedescendant; Enter, a click or a press on an option selects a single value.",
  spec: "APG: Combobox with list autocomplete",
  keyboard: [
    {
      keys: "ArrowDown",
      does: "Opens a closed panel with the first enabled option active; in an open panel moves the active option down one enabled row and stops at the last.",
    },
    {
      keys: "ArrowUp",
      does: "Opens a closed panel with the last enabled option active; in an open panel moves up one enabled row and stops at the first.",
    },
    {
      keys: "Home End",
      does: "While open, moves the active option to the first or last enabled row.",
    },
    {
      keys: "Enter",
      does: "Opens a closed panel; in an open panel selects the active option, closes, and keeps focus in the input.",
    },
    {
      keys: "Escape",
      does: "Closes the panel without choosing, restores the label of the selected value into the field and refocuses the input.",
    },
    {
      keys: "Tab",
      does: "Closes an open panel without choosing and lets focus move on normally; the key is not prevented.",
    },
  ],
  notes: [
    "Focus never leaves the input. Options carry no tabindex; the active one is announced through aria-activedescendant, and a mouse press on an option selects without moving the caret.",
    "The field's text and the query are not the same thing. After a selection the input shows the option's label, and the filter treats \"text equals the selected label\" as an empty query, so reopening the panel lists every option instead of only the selected one.",
    "There is no placeholder prop: the field is empty until something is typed or a value is selected, and label is an aria-label only, with no visible label element.",
    "A present value makes selection controlled; a present inputValue makes the text controlled. The component reports typing through onInputChange and never rewrites a controlled inputValue, so a host that does not apply it will see the field snap back.",
    "options group by their group field, but only consecutive runs share a role=group container; reordering the array can split one heading into two.",
    "Selection is single-value only. Multi-value entry needs chips and a different keyboard contract, which this component does not have.",
    "The panel is portalled and positioned under the input. It is closed and cannot be opened while disabled, and aria-expanded follows the panel.",
  ],
  examples: [
    {
      id: "combobox-basic",
      title: "Basic",
      description:
        "An uncontrolled combobox with a value selected by default, so the field opens showing its label. Click the field or start typing to open the panel; one option is disabled and cannot be chosen.",
      render() {
        const [value, setValue] = useState("banana");
        return (
          <div className="stack">
            <Combobox
              label="Fruit"
              defaultValue="banana"
              options={[
                { value: "apple", label: "Apple" },
                { value: "banana", label: "Banana" },
                { value: "cherry", label: "Cherry" },
                { value: "durian", label: "Durian", disabled: true },
              ]}
              onValueChange={(next) => setValue(next ?? "")}
            />
            <p className="muted" data-log>
              value: {value}
            </p>
          </div>
        );
      },
    },
    {
      id: "combobox-grouped",
      title: "Grouped options",
      description:
        "Consecutive options with the same group share a role=group container named by that string. The grouping is a property of the option list, not another prop.",
      render() {
        const [value, setValue] = useState("none");
        return (
          <div className="stack">
            <Combobox
              label="Ingredient"
              options={[
                { value: "orange", label: "Orange", group: "Citrus" },
                { value: "lemon", label: "Lemon", group: "Citrus" },
                { value: "strawberry", label: "Strawberry", group: "Berries" },
                { value: "blueberry", label: "Blueberry", group: "Berries" },
                { value: "basil", label: "Basil" },
              ]}
              onValueChange={(next) => setValue(next ?? "none")}
            />
            <p className="muted" data-log>
              value: {value}
            </p>
          </div>
        );
      },
    },
    {
      id: "combobox-controlled",
      title: "Controlled value and text",
      description:
        "Both value and inputValue are the host's. Selecting an option reports the value, and the host maps it back to a label; typing is reported separately and applied by the host.",
      render() {
        const options = [
          { value: "apple", label: "Apple" },
          { value: "banana", label: "Banana" },
          { value: "cherry", label: "Cherry" },
        ];
        const [value, setValue] = useState("cherry");
        const [text, setText] = useState("Cherry");
        return (
          <div className="stack">
            <Combobox
              label="Fruit"
              value={value}
              inputValue={text}
              options={options}
              onValueChange={(next) => {
                setValue(next ?? "");
                setText(options.find((option) => option.value === next)?.label ?? "");
              }}
              onInputChange={setText}
            />
            <p className="muted" data-log>
              value: {value} — typed: {text}
            </p>
          </div>
        );
      },
    },
    {
      id: "combobox-filter",
      title: "Custom filter",
      description:
        "filter replaces the default case-insensitive substring match. Here only labels that start with the query match, so typing \"ap\" lists Apple and Apricot, and typing \"e\" lists nothing.",
      render() {
        const [value, setValue] = useState("none");
        return (
          <div className="stack">
            <Combobox
              label="Fruit"
              options={[
                { value: "apple", label: "Apple" },
                { value: "apricot", label: "Apricot" },
                { value: "banana", label: "Banana" },
                { value: "blueberry", label: "Blueberry" },
                { value: "cherry", label: "Cherry" },
              ]}
              filter={(option, query) =>
                option.label.toLowerCase().startsWith(query.toLowerCase())
              }
              onValueChange={(next) => setValue(next ?? "none")}
            />
            <p className="muted" data-log>
              value: {value}
            </p>
          </div>
        );
      },
    },
    {
      id: "combobox-disabled",
      title: "Disabled",
      description:
        "A disabled combobox shows its selected label, refuses typing and clicks, and never opens its panel.",
      render() {
        return (
          <Combobox
            label="Fruit"
            defaultValue="apple"
            disabled
            options={[
              { value: "apple", label: "Apple" },
              { value: "banana", label: "Banana" },
            ]}
          />
        );
      },
    },
  ],
};
