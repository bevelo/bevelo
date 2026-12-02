import { useState } from "react";
import { Listbox } from "@bevelo/react";
import type { ComponentDoc } from "../types";

const fruits = [
  { value: "apple", label: "Apple" },
  { value: "pear", label: "Pear" },
  { value: "plum", label: "Plum" },
  { value: "cherry", label: "Cherry" },
];

const describe = (next: string | string[] | undefined): string => {
  if (Array.isArray(next)) {
    return next.length === 0 ? "nothing selected" : next.join(", ");
  }
  return next ?? "nothing selected";
};

export const doc: ComponentDoc = {
  name: "listbox",
  title: "Listbox",
  description:
    "A list of options with one tab stop and one active row. Focus stays on the listbox and the active row is announced with aria-activedescendant, which is what makes the same list reusable inside select and combobox.",
  spec: "APG: Listbox",
  keyboard: [
    { keys: "ArrowDown / ArrowUp", does: "Move the active option down or up, skipping disabled rows and stopping at the ends." },
    { keys: "Home / End", does: "Move the active option to the first or last enabled row." },
    { keys: "Enter / Space", does: "Select the active option; in multiple mode this toggles it." },
    { keys: "Ctrl+A / Cmd+A", does: "Select every enabled option, replacing the current set. Multiple mode only." },
    { keys: "printable character", does: "Typeahead: move to the next enabled label with that prefix, searching forward and wrapping once." },
    { keys: "Tab", does: "Leave the listbox and clear the typeahead buffer." },
  ],
  notes: [
    "Selection is controlled when value is present and internal when it is not; onValueChange reports either way, with undefined for a cleared single select and an array for a multi select.",
    "The listbox owns the ids of its options (a module-wide instance counter). A host that filters the rows should keep the option objects stable, because the active row is tracked by value, not by position.",
    "Options are role=option elements, not buttons: they are not tab stops, and a disabled option has no click listener at all, so it cannot be chosen by pointer either.",
    "Group headings wrap only consecutive options sharing a group; naming the same group again later starts a second group at that point. Original option order is preserved.",
    "Setting disabled on the listbox removes the tab stop and ignores keys, presses and api calls to select.",
    "A listbox with no options has nothing to make active: arrows do nothing and aria-activedescendant stays absent.",
  ],
  examples: [
    {
      id: "listbox-basic",
      title: "Single select",
      description:
        "Arrows move the active row, Enter or Space selects it, and a click on a row selects it too. The line below is the reported value.",
      render() {
        const [value, setValue] = useState("nothing selected");
        return (
          <div className="stack">
            <Listbox
              label="Fruit"
              options={fruits}
              onValueChange={(next) => setValue(describe(next))}
            />
            <p data-log className="muted">{value}</p>
          </div>
        );
      },
    },
    {
      id: "listbox-multiple",
      title: "Multiple",
      description:
        "With multiple, Enter, Space and clicks toggle a row, and Ctrl+A or Cmd+A selects every enabled option at once.",
      render() {
        const [values, setValues] = useState<string>("apple, pear");
        return (
          <div className="stack">
            <Listbox
              label="Fruit to order"
              multiple
              defaultValue={["apple", "pear"]}
              options={fruits}
              onValueChange={(next) => setValues(describe(next))}
            />
            <p data-log className="muted">{values}</p>
          </div>
        );
      },
    },
    {
      id: "listbox-grouped",
      title: "Grouped, with a disabled option",
      description:
        "Consecutive options with the same group share a heading. The disabled row is still rendered and announced, but navigation, typeahead and selection skip it.",
      render() {
        const [value, setValue] = useState("nothing selected");
        return (
          <div className="stack">
            <Listbox
              label="Shipping"
              options={[
                { value: "standard", label: "Standard", group: "Courier" },
                { value: "express", label: "Express", group: "Courier" },
                { value: "sameday", label: "Same day (sold out)", group: "Courier", disabled: true },
                { value: "locker", label: "Locker pickup", group: "Collection" },
                { value: "store", label: "Collect in store", group: "Collection" },
              ]}
              onValueChange={(next) => setValue(describe(next))}
            />
            <p data-log className="muted">{value}</p>
          </div>
        );
      },
    },
    {
      id: "listbox-controlled",
      title: "Controlled",
      description:
        "With value present the list reports a selection but never changes it; the buttons here are the host and the only way the value moves.",
      render() {
        const [value, setValue] = useState<string | undefined>("plum");
        return (
          <div className="stack">
            <Listbox
              label="Controlled fruit"
              value={value}
              options={fruits}
              onValueChange={(next) => setValue(typeof next === "string" ? next : undefined)}
            />
            <div className="row">
              <button type="button" onClick={() => setValue("cherry")}>Select cherry</button>
              <button type="button" onClick={() => setValue(undefined)}>Clear</button>
            </div>
            <p data-log className="muted">{value ?? "nothing selected"}</p>
          </div>
        );
      },
    },
  ],
};
