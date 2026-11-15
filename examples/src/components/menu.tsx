import { useRef, useState } from "react";
// `Menu` is the compound React API: the parts below are markers the root reads
// into the core menu's item model. `MenuData` is the same component with an
// items array, kept for commands that already exist as data.
import {
  Menu,
  MenuContent,
  MenuData,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@ui-kit/react";
import type { ComponentDoc } from "../types";

/** The instance the React wrapper hands to ref: its imperative api. */
interface MenuHandle {
  api: {
    open(): void;
    close(): void;
    toggle(): void;
  };
}

export const doc: ComponentDoc = {
  name: "menu",
  title: "Menu",
  description:
    "A panel of commands anchored to a trigger the host owns. In React the host writes the menu as JSX — MenuTrigger, MenuContent, MenuItem and their siblings — and the root reads those parts once into the core menu's item model; the panel is portalled and positioned, so a trigger inside a clipping ancestor still gets a menu on screen.",
  spec: "APG: Menu and Menubar",
  keyboard: [
    { keys: "ArrowDown / ArrowUp", does: "Move focus to the next or previous enabled item, wrapping at the ends." },
    { keys: "Home / End", does: "Move focus to the first or last enabled item." },
    { keys: "Enter / Space", does: "Activate the focused item: choose a command or toggle a checkbox or radio item, or open and close a submenu." },
    { keys: "ArrowRight", does: "Open the focused submenu and focus its first enabled item." },
    { keys: "ArrowLeft", does: "In a submenu, close it and return focus to its trigger item. The root panel ignores it." },
    { keys: "printable character", does: "Typeahead: focus the next enabled item whose label starts with that character, wrapping once." },
    { keys: "Escape", does: "Close the topmost open panel only, through the layer stack. A submenu returns focus to its trigger item; the root panel leaves focus where it was, because the trigger belongs to the host." },
  ],
  notes: [
    "The compound parts are markers, not DOM. MenuTrigger is the one part that renders an element — a real button — and the panel is the core menu's own portal; MenuContent, MenuGroup, MenuItem and the rest are read once into the item model and render nothing. Fragments and arrays are read through, and a wrapper the host invents around items is ignored.",
    "Labels are text: the core model's label is also the accessible name and the typeahead haystack, so JSX inside a label is flattened to its text. The icon slot is where markup goes, because the model accepts it as description children.",
    "The trigger's aria-expanded and the panel read one boolean. open makes the panel controlled; defaultOpen seeds the uncontrolled state; onOpenChange reports the trigger's request and the panel's own closes (selection, Escape, outside press, Tab).",
    "closeOnSelect false keeps the panel open for checkbox and radio items. Without a checked prop the component keeps their state, and a radio item clears its siblings in the same panel or group.",
    "Submenus are separate layers, so Escape closes one level per press and an outside press closes the submenu and the panel together. Hover opens a submenu through the injected schedule prop after hoverDelay.",
    "MenuData is the data-driven equivalent: the same behaviour with an items array and an anchor callback instead of JSX. Use it when the commands come from server output or host state rather than from markup.",
  ],
  examples: [
    {
      id: "menu-basic",
      title: "Grouped commands with shortcuts",
      description:
        "A trigger button opens a panel of commands. MenuGroup labels a related set, MenuItem takes a shortcut hint, and onAction reports the value of the chosen command before the panel closes.",
      render() {
        const [log, setLog] = useState("nothing chosen yet");
        return (
          <div className="stack">
            <div className="row">
              <Menu onAction={(value) => setLog("chose " + value)}>
                <MenuTrigger>Actions</MenuTrigger>
                <MenuContent>
                  <MenuGroup label="Project">
                    <MenuItem value="rename" shortcut="F2">
                      Rename
                    </MenuItem>
                    <MenuItem value="duplicate" shortcut="Ctrl+D">
                      Duplicate
                    </MenuItem>
                    <MenuItem value="archive" shortcut="Ctrl+Shift+A">
                      Archive
                    </MenuItem>
                  </MenuGroup>
                  <MenuSeparator />
                  <MenuItem value="delete" disabled>
                    Delete
                  </MenuItem>
                </MenuContent>
              </Menu>
            </div>
            <p data-log className="muted">
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "menu-checkable",
      title: "Checkbox and radio items",
      description:
        "closeOnSelect is off so the panel stays open while items toggle. The component keeps the checked state itself: checkbox items are independent, and a radio item clears its group.",
      render() {
        const [log, setLog] = useState("no change yet");
        return (
          <div className="stack">
            <div className="row">
              <Menu closeOnSelect={false} onAction={(value) => setLog("toggled " + value)}>
                <MenuTrigger>Format</MenuTrigger>
                <MenuContent>
                  <MenuGroup label="Style">
                    <MenuItem value="bold" kind="checkbox" shortcut="Ctrl+B">
                      Bold
                    </MenuItem>
                    <MenuItem value="italic" kind="checkbox" shortcut="Ctrl+I">
                      Italic
                    </MenuItem>
                  </MenuGroup>
                  <MenuSeparator />
                  <MenuGroup>
                    <MenuGroupLabel>Alignment</MenuGroupLabel>
                    <MenuItem value="left" kind="radio">
                      Left
                    </MenuItem>
                    <MenuItem value="centre" kind="radio">
                      Centre
                    </MenuItem>
                    <MenuItem value="right" kind="radio">
                      Right
                    </MenuItem>
                  </MenuGroup>
                </MenuContent>
              </Menu>
            </div>
            <p data-log className="muted">
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "menu-submenu",
      title: "Submenu",
      description:
        "MenuSub holds a MenuSubTrigger and its MenuSubContent. The submenu opens on hover after the delay, or from the keyboard with ArrowRight, and Escape closes one level per press.",
      render() {
        const [log, setLog] = useState("nothing chosen yet");
        return (
          <div className="stack">
            <div className="row">
              <Menu onAction={(value) => setLog("chose " + value)}>
                <MenuTrigger>File</MenuTrigger>
                <MenuContent>
                  <MenuItem value="new" shortcut="Ctrl+N">
                    New file
                  </MenuItem>
                  <MenuItem value="open" shortcut="Ctrl+O">
                    Open
                  </MenuItem>
                  <MenuSub>
                    <MenuSubTrigger value="recent">Open recent</MenuSubTrigger>
                    <MenuSubContent>
                      <MenuItem value="report">report.csv</MenuItem>
                      <MenuItem value="notes">notes.md</MenuItem>
                      <MenuSeparator />
                      <MenuItem value="clear" disabled>
                        Clear list
                      </MenuItem>
                    </MenuSubContent>
                  </MenuSub>
                  <MenuSeparator />
                  <MenuItem value="save" shortcut="Ctrl+S">
                    Save
                  </MenuItem>
                </MenuContent>
              </Menu>
            </div>
            <p data-log className="muted">
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "menu-controlled",
      title: "Controlled, opening upward",
      description:
        "With open passed in, the panel follows the host's value only. placement asks for the top and flips when there is no room, and onOpenChange reports the close the panel makes itself on Escape.",
      render() {
        const [open, setOpen] = useState(false);
        return (
          <div className="stack">
            <div className="row">
              <Menu open={open} onOpenChange={setOpen} placement="top-start" label="Sort by">
                <MenuTrigger>Sort by</MenuTrigger>
                <MenuContent>
                  <MenuItem value="name">Name</MenuItem>
                  <MenuItem value="modified">Last modified</MenuItem>
                  <MenuItem value="size">Size</MenuItem>
                </MenuContent>
              </Menu>
            </div>
            <p className="muted">open: {open ? "yes" : "no"}</p>
          </div>
        );
      },
    },
    {
      id: "menu-data",
      title: "Data-driven equivalent",
      description:
        "MenuData takes the same menu as an items array with an anchor callback. The behaviour, keyboard contract and layering are identical; only the way the host describes the commands changes.",
      render() {
        const trigger = useRef<HTMLButtonElement>(null);
        const menu = useRef<MenuHandle | null>(null);
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("nothing chosen yet");
        return (
          <div className="stack">
            <div className="row">
              <button
                ref={trigger}
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => menu.current?.api.toggle()}
              >
                Actions
              </button>
              <MenuData
                ref={menu}
                label="Actions"
                anchor={() => trigger.current ?? undefined}
                items={[
                  { id: "rename", label: "Rename", shortcut: "F2" },
                  { id: "duplicate", label: "Duplicate", shortcut: "Ctrl+D" },
                  { id: "separator", label: "", kind: "separator" },
                  { id: "delete", label: "Delete", disabled: true },
                ]}
                onSelect={(id) => setLog("chose " + id)}
                onOpenChange={setOpen}
              />
            </div>
            <p data-log className="muted">
              {log}
            </p>
          </div>
        );
      },
    },
  ],
};
