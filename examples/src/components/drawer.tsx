import { useState } from "react";
import { Drawer } from "@ui-kit/react";
import type { Child } from "@ui-kit/core";
import type { ComponentDoc } from "../types";

// Drawer content is a Child[] description tree, like dialog's.
function body(close: () => void, text: string): Child[] {
  return [
    { tag: "p", children: [text] },
    { tag: "button", attrs: { type: "button" }, on: { click: close }, children: ["Close drawer"] },
  ];
}

export const doc: ComponentDoc = {
  name: "drawer",
  title: "Drawer",
  description:
    "A dialog anchored to one edge of the viewport, for navigation or a detail panel that belongs beside the page rather than over the middle of it. It is the dialog family with two extra props — the layer stack, focus trap, dismissal and focus restore are the shared dialog implementation, not a copy.",
  spec: "APG: Dialog (Modal Dialog)",
  keyboard: [
    { keys: "Escape", does: "Asks to close (unless dismissible is false); only the top layer answers." },
    { keys: "Tab", does: "Cycles the focusable content while the drawer is modal." },
    { keys: "Shift+Tab", does: "Cycles backwards through the same content." },
  ],
  notes: [
    "side is \"top\", \"right\", \"bottom\" or \"left\" (default \"right\"). size is a length in pixels along the anchored axis — width for left/right, height for top/bottom — written inline because it is a host number, not a design token.",
    "size=0 means \"not set\": the stylesheet decides the dimension. The component still publishes data-side and data-size so the stylesheet can style the side without a second copy of the value.",
    "modal defaults to true, so the page is inert and focus is trapped. modal=false keeps the page usable: aria-modal is dropped and no backdrop is rendered, but the drawer is still a dialog and Escape still applies.",
    "Every dialog prop is accepted: open/defaultOpen, dismissible, initialFocus, label, description, children, onOpenChange.",
  ],
  examples: [
    {
      id: "drawer-right",
      title: "Right, controlled",
      description:
        "The common case: a fixed-width panel sliding in from the right, with the open value owned by the host and every dismissal reported with its reason.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("nothing has happened yet");
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setOpen(true)}>
                Open right drawer
              </button>
            </div>
            <Drawer
              open={open}
              side="right"
              size={320}
              label="Filters"
              description="Narrow the list without leaving it."
              onOpenChange={(next, reason) => {
                setOpen(next);
                setLog(`onOpenChange(${next}, "${reason}")`);
              }}
              children={body(() => setOpen(false), "The width comes from size, so this panel is 320px wide on any screen.")}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "drawer-bottom",
      title: "Bottom, host-controlled",
      description:
        "A bottom sheet with a height instead of a width. The host owns the open value, so a button outside opens it and the close button inside writes the value back.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("closed");
        return (
          <div className="stack">
            <div className="row">
              <button
                type="button"
                onClick={() => {
                  setOpen(true);
                  setLog('open after "imperative"');
                }}
              >
                Open bottom drawer
              </button>
            </div>
            <Drawer
              open={open}
              side="bottom"
              size={240}
              label="Share"
              description="A sheet anchored to the bottom edge."
              onOpenChange={(next, reason) => {
                setOpen(next);
                setLog(`${next ? "open" : "closed"} after "${reason}"`);
              }}
              children={body(() => setOpen(false), "For a top or bottom drawer size is the height, not the width.")}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "drawer-non-modal",
      title: "Non-modal",
      description:
        "modal=false leaves the page usable: no backdrop, no inertness, and no focus trap. Tab can leave the drawer and the page beneath keeps working — use it for a panel that is an alternative to the page, not a decision over it.",
      render() {
        const [open, setOpen] = useState(true);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setOpen(true)}>
                Open non-modal drawer
              </button>
              <button type="button" onClick={() => setOpen(false)}>
                Close it from outside
              </button>
            </div>
            <Drawer
              open={open}
              modal={false}
              side="left"
              size={280}
              label="Inspector"
              description="The page stays interactive while this panel is open."
              onOpenChange={setOpen}
              children={body(() => setOpen(false), "Nothing behind this panel is inert, so a click outside reaches the page again — and the outside press is still a dismissal.")}
            />
          </div>
        );
      },
    },
    {
      id: "drawer-stylesheet-size",
      title: "Size left to the stylesheet",
      description:
        "size=0 writes no inline dimension, so the stylesheet owns the width. data-side and data-size are still published for it to select on.",
      render() {
        const [open, setOpen] = useState(false);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setOpen(true)}>
                Open free-width drawer
              </button>
            </div>
            <Drawer
              open={open}
              side="right"
              size={0}
              label="Free width"
              description="The width is whatever the stylesheet says."
              onOpenChange={setOpen}
              children={body(() => setOpen(false), "Pass a number when the host knows the length; pass 0 when a stylesheet should own it.")}
            />
          </div>
        );
      },
    },
  ],
};
