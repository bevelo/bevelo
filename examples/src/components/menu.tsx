import { useRef, useState } from "react";
import { Menu } from "@ui-kit/react";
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
    "A panel of commands anchored to a trigger the host owns. The panel is portalled and positioned, so a trigger inside a clipping ancestor still gets a menu on screen; the same file also renders submenus and checkbox or radio items, because they are one behaviour with a flag.",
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
    "The host owns the trigger: a click on it calls api.open(), api.close() or api.toggle() through a ref. The panel is placed against the anchor callback, which is read again on every reposition, so a trigger that moves keeps its menu attached.",
    "open makes the panel controlled; defaultOpen seeds the uncontrolled state. onOpenChange reports every change, and onSelect reports an activated item by id before the panel closes. closeOnSelect false keeps the panel open, which is what a checkbox or radio item needs.",
    "Checkbox and radio items keep their own checked state unless the host passes checked on the item. Radio items update only their siblings in the same panel (or the same group), and the internal state is keyed by the item's path in the menu, so two menus do not share a checked item.",
    "Submenus are separate layers, so Escape closes one level per press, and an outside press closes the submenu and the panel together when it lands outside both.",
    "Hover opens a submenu through the injected schedule prop after hoverDelay, so a host or a test owns the clock. A pointer open does not move focus; a key or click open does.",
    "There is no Tab or focus-out handling: Tab moves on and leaves the panel open until an outside press or Escape. There is also no close on scroll or resize beyond the position binding following the anchor.",
    "Icons and other composed content are core description children (Child), not React nodes: they are written as tag, attrs and children objects.",
  ],
  examples: [
    {
      id: "menu-basic",
      title: "Basic",
      description:
        "A trigger button toggles the panel through the instance api. Selecting a command reports its id and closes the panel.",
      render() {
        const triggerRef = useRef<HTMLButtonElement>(null);
        const menuRef = useRef<MenuHandle | null>(null);
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("nothing selected yet");
        return (
          <div className="stack">
            <div className="row">
              <button
                ref={triggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => menuRef.current?.api.toggle()}
              >
                Actions
              </button>
              <Menu
                ref={menuRef}
                label="Actions"
                anchor={() => triggerRef.current ?? undefined}
                items={[
                  { id: "rename", label: "Rename", shortcut: "F2" },
                  { id: "duplicate", label: "Duplicate", shortcut: "Ctrl+D" },
                  { id: "archive", label: "Archive", shortcut: "Ctrl+Shift+A" },
                  { id: "separator", label: "", kind: "separator" },
                  { id: "delete", label: "Delete", disabled: true },
                ]}
                onSelect={(id) => setLog("selected " + id)}
                onOpenChange={setOpen}
              />
            </div>
            <p data-log className="muted">{log}</p>
            <p className="muted">open: {open ? "yes" : "no"}</p>
          </div>
        );
      },
    },
    {
      id: "menu-checkable",
      title: "Checkbox and radio items",
      description:
        "closeOnSelect is off so the panel stays open while items toggle. Without a checked prop on every item the component keeps the state itself, and a radio item clears its siblings.",
      render() {
        const triggerRef = useRef<HTMLButtonElement>(null);
        const menuRef = useRef<MenuHandle | null>(null);
        const [log, setLog] = useState("no change yet");
        return (
          <div className="stack">
            <div className="row">
              <button
                ref={triggerRef}
                type="button"
                aria-haspopup="menu"
                onClick={() => menuRef.current?.api.open()}
              >
                Format
              </button>
              <Menu
                ref={menuRef}
                label="Format"
                anchor={() => triggerRef.current ?? undefined}
                closeOnSelect={false}
                items={[
                  { id: "bold", label: "Bold", kind: "checkbox", checked: true, shortcut: "Ctrl+B" },
                  { id: "italic", label: "Italic", kind: "checkbox", shortcut: "Ctrl+I" },
                  { id: "separator", label: "", kind: "separator" },
                  {
                    id: "alignment",
                    label: "Alignment",
                    kind: "group",
                    children: [
                      { id: "left", label: "Left", kind: "radio", checked: true },
                      { id: "centre", label: "Centre", kind: "radio" },
                      { id: "right", label: "Right", kind: "radio" },
                    ],
                  },
                ]}
                onSelect={(id) => setLog("toggled " + id)}
              />
            </div>
            <p data-log className="muted">{log}</p>
          </div>
        );
      },
    },
    {
      id: "menu-submenu",
      title: "Submenu",
      description:
        "A submenu opens on hover after the delay, or from the keyboard with ArrowRight, and closes with ArrowLeft or its own Escape.",
      render() {
        const triggerRef = useRef<HTMLButtonElement>(null);
        const menuRef = useRef<MenuHandle | null>(null);
        const [log, setLog] = useState("nothing selected yet");
        return (
          <div className="stack">
            <div className="row">
              <button
                ref={triggerRef}
                type="button"
                aria-haspopup="menu"
                onClick={() => menuRef.current?.api.open()}
              >
                File
              </button>
              <Menu
                ref={menuRef}
                label="File"
                anchor={() => triggerRef.current ?? undefined}
                items={[
                  { id: "new", label: "New file", shortcut: "Ctrl+N" },
                  { id: "open", label: "Open", shortcut: "Ctrl+O" },
                  {
                    id: "recent",
                    label: "Open recent",
                    kind: "submenu",
                    children: [
                      { id: "report", label: "report.csv" },
                      { id: "notes", label: "notes.md" },
                      { id: "sep-recent", label: "", kind: "separator" },
                      { id: "clear", label: "Clear list", disabled: true },
                    ],
                  },
                  { id: "sep-file", label: "", kind: "separator" },
                  { id: "save", label: "Save", shortcut: "Ctrl+S" },
                ]}
                onSelect={(id) => setLog("selected " + id)}
              />
            </div>
            <p data-log className="muted">{log}</p>
          </div>
        );
      },
    },
    {
      id: "menu-controlled",
      title: "Controlled, opening upward",
      description:
        "With open passed in, the panel follows the host's value only. placement asks for the top and flips when there is no room, so a trigger near the bottom of the page still gets a usable panel.",
      render() {
        const triggerRef = useRef<HTMLButtonElement>(null);
        const [open, setOpen] = useState(false);
        return (
          <div className="stack">
            <div className="row">
              <button
                ref={triggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen((current) => !current)}
              >
                Sort by
              </button>
              <Menu
                label="Sort by"
                open={open}
                onOpenChange={setOpen}
                placement="top-start"
                anchor={() => triggerRef.current ?? undefined}
                items={[
                  { id: "name", label: "Name" },
                  { id: "modified", label: "Last modified" },
                  { id: "size", label: "Size" },
                ]}
              />
            </div>
            <p className="muted">open: {open ? "yes" : "no"}</p>
          </div>
        );
      },
    },
  ],
};