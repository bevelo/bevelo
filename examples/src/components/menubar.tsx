import { useRef, useState } from "react";
import { Menubar } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

interface MenubarHandle {
  api: {
    focusItem(value: string): void;
  };
}

const menus = [
  { value: "file", label: "File" },
  { value: "edit", label: "Edit" },
  { value: "view", label: "View" },
];

export const doc: ComponentDoc = {
  name: "menubar",
  title: "Menubar",
  description:
    "A horizontal row of menu buttons with one tab stop. The bar manages focus and reports intent only: it never renders a popup, so a host opens the menu itself and feeds the open value back through expanded.",
  spec: "APG: Menu and Menubar",
  keyboard: [
    { keys: "ArrowLeft / ArrowRight", does: "Move focus between items, wrapping at the ends of the bar." },
    { keys: "Home / End", does: "Move focus to the first or last item." },
    { keys: "Enter / Space", does: "Report onMenuOpen for the focused item, unless it is disabled." },
    { keys: "Escape", does: "Report onMenuClose. Fires even when expanded is empty, so a host can use it as a dismissal request." },
  ],
  notes: [
    "This component renders no popup and positions nothing. onMenuOpen is a request; the host decides where the menu appears (the Menu component is the panel) and passes the open item's value back as expanded.",
    "expanded is read, never written: it only decides aria-expanded and data-state on the matching button. An empty string means nothing is open.",
    "The Escape handler is on the bar, so it fires only while focus is inside the bar. Once focus moves into a host-rendered popup, the host owns Escape.",
    "Roving focus comes from the shared engine: exactly one button is tabbable, disabled items are skipped by every movement, and a bar whose items are all disabled has no tab stop at all.",
    "api.focusItem(value) moves the tab stop and focus, for a host shortcut. The bar does not expose the items' elements.",
  ],
  examples: [
    {
      id: "menubar-basic",
      title: "Basic",
      description:
        "Clicking or pressing a menu button reports it. The bar shows the reported value as aria-expanded and data-state=open on that button.",
      render() {
        const [expanded, setExpanded] = useState("");
        const [log, setLog] = useState("nothing reported yet");
        return (
          <div className="stack">
            <Menubar
              label="Editor"
              items={menus}
              expanded={expanded}
              onMenuOpen={(value) => {
                setExpanded(value);
                setLog("open requested: " + value);
              }}
              onMenuClose={() => {
                setExpanded("");
                setLog("close requested");
              }}
            />
            <p data-log className="muted">{log}</p>
            <p className="muted">expanded: {expanded === "" ? "none" : expanded}</p>
          </div>
        );
      },
    },
    {
      id: "menubar-disabled",
      title: "A disabled item",
      description:
        "A disabled item is rendered and announced but cannot open a menu, and the arrow keys step over it.",
      render() {
        const [expanded, setExpanded] = useState("");
        return (
          <div className="stack">
            <Menubar
              label="Editor with a disabled menu"
              items={[
                { value: "file", label: "File" },
                { value: "edit", label: "Edit", disabled: true },
                { value: "view", label: "View" },
              ]}
              expanded={expanded}
              onMenuOpen={setExpanded}
              onMenuClose={() => setExpanded("")}
            />
            <p className="muted">expanded: {expanded === "" ? "none" : expanded}</p>
          </div>
        );
      },
    },
    {
      id: "menubar-host-popup",
      title: "The host owns the popup",
      description:
        "The bar reports which menu to open; here the host draws a stand-in panel under the bar and closes it on Escape or on its own button, feeding expanded back each time.",
      render() {
        const [expanded, setExpanded] = useState("");
        return (
          <div className="stack">
            <Menubar
              label="Editor"
              items={menus}
              expanded={expanded}
              onMenuOpen={(value) => setExpanded((current) => (current === value ? "" : value))}
              onMenuClose={() => setExpanded("")}
            />
            {expanded === "" ? (
              <p className="muted">Nothing open. A host would portal the menu here.</p>
            ) : (
              <div role="region" aria-label={expanded + " menu"}>
                <p>The host would render the {expanded} menu here, anchored to that button.</p>
                <button type="button" onClick={() => setExpanded("")}>Close</button>
              </div>
            )}
          </div>
        );
      },
    },
    {
      id: "menubar-api-focus",
      title: "Moving focus from outside",
      description:
        "api.focusItem moves the roving tab stop and focus, which is what a host shortcut needs after the bar has been mounted.",
      render() {
        const barRef = useRef<MenubarHandle | null>(null);
        return (
          <div className="stack">
            <Menubar ref={barRef} label="Editor" items={menus} />
            <div className="row">
              <button type="button" onClick={() => barRef.current?.api.focusItem("view")}>
                Focus the View menu
              </button>
            </div>
            <p className="muted">Then use the arrows: focus is on View and moves with the roving tab stop.</p>
          </div>
        );
      },
    },
  ],
};