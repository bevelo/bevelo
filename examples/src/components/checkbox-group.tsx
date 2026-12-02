import { useState } from "react";
import { icon } from "@bevelo/icons";
import { CheckboxGroup } from "@bevelo/react";
import type { ComponentDoc } from "../types";

const permissions = [
  { id: "read", label: "Read", description: "See the project and its history" },
  { id: "write", label: "Write", description: "Push commits and open pull requests" },
  { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
];

export const doc: ComponentDoc = {
  name: "checkbox-group",
  title: "Checkbox group",
  description:
    "A set of checkboxes with one accessible name, one tab stop and one reported value. The arrow keys move between boxes (the tabindex travels with focus), Space toggles, and every report is the chosen ids in item order — never in the order they were clicked.",
  spec: "APG: Checkbox (group)",
  keyboard: [
    { keys: "Space", does: "Toggles the focused box." },
    { keys: "ArrowDown ArrowUp", does: "Moves focus to the next or previous box, skipping disabled ones." },
    { keys: "Home End", does: "Moves to the first or last enabled box." },
  ],
  notes: [
    "The items are span[role=checkbox] controls, not native inputs: a group with a single roving tab stop is a composite widget, and mixing native tab order with a roving tabindex would give each box its own tab stop. A native checkbox is used when a host wants one box, not a group.",
    "value is controlled when present; without it the group writes defaultValue and reports every change. A refused report leaves the group as it was.",
    "description is rendered beside the label but is presentational: the accessible name stays label. Exposing it would need generated ids, which the kit avoids so server and client markup agree.",
    "A group-level disabled disables every box; a disabled item is skipped by the arrows and cannot be toggled.",
  ],
  examples: [
    {
      id: "checkbox-group-basic",
      title: "Basic",
      description:
        "Uncontrolled with a default selection. The reported array is always in item order, and every box has a description beside it.",
      render() {
        const [value, setValue] = useState<string[]>(["read"]);
        return (
          <div className="stack">
            <CheckboxGroup label="Permissions" items={permissions} defaultValue={["read"]} onValueChange={setValue} />
            <p data-log>value: {value.length === 0 ? "nothing chosen" : value.join(", ")}</p>
          </div>
        );
      },
    },
    {
      id: "checkbox-group-controlled",
      title: "Controlled",
      description:
        "The host owns the value and applies what onValueChange reports. The buttons exercise the same report path the boxes use.",
      render() {
        const [value, setValue] = useState<string[]>(["read", "write"]);
        return (
          <div className="stack">
            <CheckboxGroup label="Permissions" items={permissions} value={value} onValueChange={setValue} />
            <div className="row">
              <button type="button" onClick={() => setValue(permissions.map((item) => item.id))}>
                Select all
              </button>
              <button type="button" onClick={() => setValue([])}>
                Clear
              </button>
            </div>
            <p data-log>value: {value.length === 0 ? "nothing chosen" : value.join(", ")}</p>
          </div>
        );
      },
    },
    {
      id: "checkbox-group-disabled",
      title: "Disabled items and a disabled group",
      description:
        "A disabled item is skipped by the arrows and cannot be toggled; the group-level disabled switch disables every box at once.",
      render() {
        const [groupDisabled, setGroupDisabled] = useState(false);
        const items = [...permissions.slice(0, 2), { ...permissions[2]!, disabled: true }];
        return (
          <div className="stack">
            <CheckboxGroup label="Permissions" items={items} defaultValue={["read"]} disabled={groupDisabled} />
            <div className="row">
              <button type="button" onClick={() => setGroupDisabled((value) => !value)}>
                {groupDisabled ? "Enable the group" : "Disable the group"}
              </button>
              <span className="muted">Admin is always disabled</span>
            </div>
          </div>
        );
      },
    },
    {
      id: "checkbox-group-custom",
      title: "Custom marks",
      description:
        "An item's indicator is a description slot, so a host can draw something other than a tick. The mark is aria-hidden: the box keeps its label as its name.",
      render() {
        const [value, setValue] = useState<string[]>(["write"]);
        // The item's icon is a description slot, and @bevelo/icons is description
        // data — so the same call a non-React adapter would make works here.
        const items = [
          { id: "read", label: "Read", icon: [icon("eye")] },
          { id: "write", label: "Write", icon: [icon("edit")] },
        ];
        return (
          <div className="stack">
            <CheckboxGroup label="Abilities" items={items} value={value} onValueChange={setValue} />
            <p data-log>value: {value.join(", ") || "nothing chosen"}</p>
          </div>
        );
      },
    },
  ],
};