import { useState } from "react";
import { TriggerMenu } from "@ui-kit/react";
import type { PrimitiveMenuItem as MenuItem } from "@ui-kit/core/menu";
import type { ComponentDoc } from "../types";

const fileActions: readonly MenuItem[] = [
  { id: "new", label: "New file", shortcut: "mod+N" },
  { id: "open", label: "Open...", shortcut: "mod+O" },
  { id: "save", label: "Save", shortcut: "mod+S" },
  { id: "separator-1", label: "", kind: "separator" },
  { id: "delete", label: "Delete", disabled: true },
];

const viewActions: readonly MenuItem[] = [
  { id: "bold", label: "Bold", kind: "checkbox" },
  { id: "italic", label: "Italic", kind: "checkbox" },
  { id: "separator-2", label: "", kind: "separator" },
  { id: "align-left", label: "Left", kind: "radio" },
  { id: "align-centre", label: "Centre", kind: "radio" },
  { id: "align-right", label: "Right", kind: "radio" },
];

const shareActions: readonly MenuItem[] = [
  { id: "rename", label: "Rename", shortcut: "F2" },
  {
    id: "share",
    label: "Share",
    children: [
      { id: "copy-link", label: "Copy link" },
      { id: "email", label: "Email..." },
    ],
  },
  { id: "separator-3", label: "", kind: "separator" },
  {
    id: "export",
    label: "Export",
    kind: "group",
    children: [
      { id: "export-pdf", label: "as PDF" },
      { id: "export-markdown", label: "as Markdown" },
    ],
  },
];

export const doc: ComponentDoc = {
  name: "trigger-menu",
  title: "Trigger menu",
  description:
    "A button that opens a menu: the three lines most hosts were writing around Menu, packaged as one component. The panel is a real Menu instance mounted by the wrapper, so its items, keyboard contract, layering and placement are the menu's own.",
  spec: "APG: Menu button",
  keyboard: [
    {
      keys: "Enter",
      does: "On the trigger, opens or closes the panel (the press is prevented so the button does not also fire its own click); in the panel, activates the focused item.",
    },
    {
      keys: "Space",
      does: "On the trigger, opens or closes the panel; in the panel, activates the focused item.",
    },
    {
      keys: "ArrowDown",
      does: "In the panel: moves to the next item. The panel's roving engine is vertical, so Up and Down are its arrows.",
    },
    { keys: "ArrowUp", does: "In the panel: moves to the previous item." },
    { keys: "Home", does: "In the panel: moves to the first enabled item." },
    { keys: "End", does: "In the panel: moves to the last enabled item." },
    {
      keys: "ArrowRight",
      does: "Opens the focused item's submenu, if it has one.",
    },
    {
      keys: "ArrowLeft",
      does: "Closes the current submenu; on the root panel it does nothing.",
    },
    {
      keys: "Escape",
      does: "Closes the topmost open panel and returns focus to the trigger.",
    },
    {
      keys: "a-z 0-9",
      does: "In the panel: typeahead, moving focus to the next item whose label starts with that character.",
    },
  ],
  notes: [
    "This is a wrapper, not a second menu: items, placement and label are passed to a Menu instance the wrapper mounts, so anything Menu can render a trigger menu can render.",
    "The trigger mirrors the hosted menu, so aria-expanded and data-state cannot disagree with what is on screen. Passing open makes the trigger controlled; a controlled host that ignores onOpenChange stops the trigger opening at all.",
    "Escape and choosing an item return focus to the trigger, because the close was the trigger's. An outside press does not, because the pointer already went somewhere else.",
    "closeOnSelect is fixed to true here, and hoverDelay and schedule are not exposed: a host that needs a menu that stays open, or a different hover clock, uses Menu directly with its own trigger.",
    "The trigger has no disabled prop, so there is no way to disable the button from this component.",
    "Checkbox and radio items change their own aria-checked, but onSelect reports only the item's id. A checked passed on an item is its starting value: after the first press the menu's internal copy wins, so the checked state cannot be fully controlled from this component.",
    "The trigger's id is generated per instance (\"trigger-menu-N\"), and the panel's accessible name is label, defaulting to the trigger label.",
    "The panel is portalled to the layer root and positioned against the trigger, so a placement that does not fit the viewport flips to the opposite side.",
  ],
  examples: [
    {
      id: "trigger-menu-basic",
      title: "Basic",
      description:
        "A command menu with shortcut hints, a separator and one disabled command. Choosing an item reports its id and returns focus to the trigger.",
      render() {
        const [chosen, setChosen] = useState("nothing chosen");
        return (
          <div className="stack">
            <TriggerMenu
              triggerLabel="File actions"
              items={fileActions}
              onSelect={setChosen}
            />
            <p className="muted" data-log>
              chosen: {chosen}
            </p>
          </div>
        );
      },
    },
    {
      id: "trigger-menu-checked",
      title: "Checkbox and radio items",
      description:
        "Checkbox and radio items keep their checked state in the menu and flip their own aria-checked. onSelect reports the id, so the host learns what was pressed without having to send the state back.",
      render() {
        const [chosen, setChosen] = useState("nothing chosen");
        return (
          <div className="stack">
            <TriggerMenu triggerLabel="View" items={viewActions} onSelect={setChosen} />
            <p className="muted" data-log>
              last command: {chosen}. Open the menu again to see the state the menu kept.
            </p>
          </div>
        );
      },
    },
    {
      id: "trigger-menu-submenu",
      title: "Submenu and group",
      description:
        "A submenu opens beside its item with ArrowRight or hover, and a group nests items without opening anything. Escape closes one level at a time, from the inside out.",
      render() {
        const [chosen, setChosen] = useState("nothing chosen");
        return (
          <div className="stack">
            <TriggerMenu
              triggerLabel="More actions"
              items={shareActions}
              placement="right-start"
              onSelect={setChosen}
            />
            <p className="muted" data-log>
              chosen: {chosen}
            </p>
          </div>
        );
      },
    },
    {
      id: "trigger-menu-controlled",
      title: "Controlled",
      description:
        "open puts the host in charge of whether the panel is open. onOpenChange reports every change, including the one Escape causes, and the example applies it so the trigger stays usable.",
      render() {
        const [open, setOpen] = useState(false);
        return (
          <div className="row">
            <TriggerMenu
              triggerLabel="Controlled menu"
              items={fileActions}
              open={open}
              onOpenChange={setOpen}
            />
            <button type="button" onClick={() => setOpen(true)}>
              Open from the host
            </button>
            <p className="muted" data-log>
              open: {String(open)}
            </p>
          </div>
        );
      },
    },
  ],
};
