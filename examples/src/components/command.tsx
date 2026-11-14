import { useState } from "react";
import { Command } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "command",
  title: "Command palette",
  description:
    "A search field over a host-owned, grouped command list, shown as a non-modal dialog centred in the viewport. The palette owns filtering, the active row and open/close; the commands, their actions and the trigger belong to the host.",
  spec: "APG: Combobox (list autocomplete) inside a dialog",
  keyboard: [
    {
      keys: "ArrowDown ArrowUp",
      does: "Move the active row by one enabled row. The move stops at the ends instead of wrapping.",
    },
    {
      keys: "Home End",
      does: "Move the active row to the first or last enabled row.",
    },
    {
      keys: "Enter",
      does: "Runs the active command, calls its own run callback before onRun, and closes the palette.",
    },
    {
      keys: "Escape",
      does: "Closes the palette without running anything and reports the close with reason \"escape-key\".",
    },
  ],
  notes: [
    "There is no trigger and no shortcut binding. The host opens the palette from its own button or shortcut and controls open; a document-level shortcut would need modifier normalisation, focus restoration and collision policy, which belong to a shortcuts layer.",
    "The palette root is marked as a portal and is fixed at the centre of the viewport, with a high z-index and no positioning engine. It is hidden rather than unmounted while closed, so placement does not depend on its parent; because the panel is the component's root element, the React adapter places it in the host's container rather than in the shared layer root.",
    "Opening clears an uncontrolled query and the active row; a controlled query is the host's to clear.",
    "Focus moves to the search field when the palette opens and returns to whatever had focus before when it closes. The panel does not trap focus, so Tab can leave it while it stays open.",
    "Only Escape and running a command close the palette from the component. There is no outside-press dismissal and no backdrop: a click elsewhere on the page leaves it open, so a host that wants the usual palette behaviour closes it from its own overlay or scrim.",
    "A present open makes the palette controlled: every user request is reported through onOpenChange with a reason and the host must apply it. A present query is controlled the same way and is write-only unless onQueryChange is wired.",
    "Disabled rows stay rendered with aria-disabled and are skipped by the arrows, Enter, a click and api.run. The empty state is a role=status line reading \"No commands found\".",
    "filter replaces the default substring match over labels and keywords; the exported filterCommandGroups uses the same predicate, so a host can render a count that cannot drift.",
  ],
  examples: [
    {
      id: "command-basic",
      title: "Basic",
      description:
        "A host button opens the palette; open is controlled and every close reason is reported. Running a command writes its id to the log below.",
      render() {
        const [open, setOpen] = useState(false);
        const [last, setLast] = useState("nothing run yet");
        return (
          <div className="stack">
            <button type="button" onClick={() => setOpen(true)}>
              Open command palette
            </button>
            <p className="muted" data-log>
              last run: {last}
            </p>
            <Command
              open={open}
              onOpenChange={(next) => setOpen(next)}
              onRun={(id) => setLast(id)}
              groups={[
                {
                  id: "file",
                  label: "File",
                  items: [
                    { id: "new-file", label: "New file", shortcut: "mod+n" },
                    { id: "save", label: "Save", shortcut: "mod+s" },
                  ],
                },
                {
                  id: "edit",
                  label: "Edit",
                  items: [
                    { id: "rename", label: "Rename", keywords: ["title", "name"] },
                    { id: "delete", label: "Delete permanently", disabled: true },
                  ],
                },
              ]}
            />
          </div>
        );
      },
    },
    {
      id: "command-disabled-item",
      title: "Disabled command",
      description:
        "The disabled row is announced but can never become active, so Enter and a click cannot run it. Typing its label still lists it.",
      render() {
        const [open, setOpen] = useState(false);
        const [last, setLast] = useState("nothing run yet");
        return (
          <div className="stack">
            <button type="button" onClick={() => setOpen(true)}>
              Open command palette
            </button>
            <p className="muted" data-log>
              last run: {last}
            </p>
            <Command
              open={open}
              onOpenChange={(next) => setOpen(next)}
              onRun={(id) => setLast(id)}
              groups={[
                {
                  id: "workspace",
                  label: "Workspace",
                  items: [
                    { id: "invite", label: "Invite a member" },
                    {
                      id: "delete-workspace",
                      label: "Delete workspace",
                      keywords: ["remove", "destroy"],
                      disabled: true,
                    },
                    { id: "settings", label: "Workspace settings" },
                  ],
                },
              ]}
            />
          </div>
        );
      },
    },
    {
      id: "command-controlled-query",
      title: "Controlled query",
      description:
        "The host owns query and applies each keystroke from onQueryChange. Opening the palette clears the query here because the host does it, not the component.",
      render() {
        const [open, setOpen] = useState(false);
        const [query, setQuery] = useState("");
        return (
          <div className="stack">
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setOpen(true);
              }}
            >
              Open command palette
            </button>
            <p className="muted" data-log>
              query: {query === "" ? "(empty)" : query}
            </p>
            <Command
              open={open}
              query={query}
              onQueryChange={setQuery}
              onOpenChange={(next) => setOpen(next)}
              groups={[
                {
                  id: "go",
                  label: "Go to",
                  items: [
                    { id: "go-home", label: "Home" },
                    { id: "go-inbox", label: "Inbox" },
                    { id: "go-reports", label: "Reports" },
                  ],
                },
              ]}
            />
          </div>
        );
      },
    },
    {
      id: "command-custom-filter",
      title: "Custom filter",
      description:
        "filter replaces the default label-and-keyword match. Here the stable id is matched instead of the label, so a key such as \"billing\" still finds the row after the visible text changes.",
      render() {
        const [open, setOpen] = useState(false);
        const [last, setLast] = useState("nothing run yet");
        return (
          <div className="stack">
            <button type="button" onClick={() => setOpen(true)}>
              Open command palette
            </button>
            <p className="muted" data-log>
              last run: {last}
            </p>
            <Command
              open={open}
              onOpenChange={(next) => setOpen(next)}
              onRun={(id) => setLast(id)}
              filter={(item, query) => item.id.toLowerCase().includes(query.trim().toLowerCase())}
              groups={[
                {
                  id: "actions",
                  label: "Actions",
                  items: [
                    { id: "open-settings", label: "Settings" },
                    { id: "open-members", label: "Members" },
                    { id: "open-billing", label: "Billing" },
                  ],
                },
              ]}
            />
          </div>
        );
      },
    },
  ],
};
