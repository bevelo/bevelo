import { ContextMenu } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "context-menu",
  title: "Context menu",
  description:
    "A menu opened at a point the host names. The right-click, long-press and Shift+F10 gestures already belong to Menu's contextTrigger; this component serves the case that path cannot — a point no DOM area owns, such as a canvas, a row handler or a shell's native menu callback.",
  spec: "APG: Menu Button",
  notes: [
    "x and y are the anchor, in CSS pixels from the viewport's top-left. The component renders a zero-sized fixed element at that point and lets the menu position against it, so flip, shift, layers, Escape ownership and focus restoration are the popups foundation's, unchanged.",
    "items is the same MenuItem list Menu takes, including checkbox, radio, group and submenu entries. A context menu is not a reduced menu.",
    "open is controlled when present and defaultOpen is the uncontrolled fallback. onOpenChange reports every request with the reason, so a host can tell a dismiss from a selection.",
    "The menu is portalled onto the platform's layer stack, so a host's overflow clipping cannot cut it off and the z-order between menus is one document order rather than a z-index race.",
    "It is opened by the host, not by a trigger: render it with open (or defaultOpen) when the pointer event that should open it has already happened.",
  ],
  examples: [
    {
      id: "context-menu-basic",
      title: "At a point",
      description:
        "A menu anchored at a fixed point, as a canvas would open one on a long press. The items are the same entries a Menu takes.",
      render() {
        return (
          <ContextMenu
            x={120}
            y={80}
            label="Canvas actions"
            defaultOpen
            items={[
              { id: "duplicate", label: "Duplicate", shortcut: "Ctrl+D" },
              { id: "bring-front", label: "Bring to front", shortcut: "Ctrl+]" },
              { id: "separator", label: "", kind: "separator" },
              { id: "delete", label: "Delete", shortcut: "Del" },
            ]}
          />
        );
      },
    },
    {
      id: "context-menu-submenu",
      title: "With a submenu",
      description:
        "A submenu entry opens to the side with hover intent or the Right key; the submenu panel is itself portalled, so a narrow window cannot clip it.",
      render() {
        return (
          <ContextMenu
            x={160}
            y={100}
            label="Row actions"
            defaultOpen
            items={[
              { id: "open", label: "Open" },
              {
                id: "move",
                label: "Move to",
                kind: "submenu",
                children: [
                  { id: "inbox", label: "Inbox" },
                  { id: "archive", label: "Archive" },
                ],
              },
              { id: "separator", label: "", kind: "separator" },
              { id: "remove", label: "Remove", disabled: true },
            ]}
          />
        );
      },
    },
    {
      id: "context-menu-checkbox",
      title: "Checkbox entries",
      description:
        "Toggle entries keep their checked state in the menu and report it through onSelect. A disabled entry stays visible and announced so the reason it is unavailable stays discoverable.",
      render() {
        return (
          <ContextMenu
            x={140}
            y={90}
            label="View options"
            defaultOpen
            items={[
              { id: "grid", label: "Show grid", kind: "checkbox", checked: true },
              { id: "snap", label: "Snap to grid", kind: "checkbox", checked: false },
              { id: "rulers", label: "Show rulers", kind: "checkbox" },
            ]}
          />
        );
      },
    },
  ],
};
