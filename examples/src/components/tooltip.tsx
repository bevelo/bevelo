import { useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "tooltip",
  title: "Tooltip",
  description:
    "A short text label attached to an anchor the host owns. TooltipTrigger wires hover and focus on the host's element; the component owns the delay policy, the portalled panel, the placement and Escape. It never takes focus: a tooltip is a description, and moving focus into one would strand a keyboard user.",
  spec: "APG: Tooltip",
  keyboard: [
    {
      keys: "Escape",
      does: "Closes the open tooltip. It is the only dismissal the component performs without the host asking.",
    },
  ],
  notes: [
    "TooltipTrigger clones the host's element and attaches pointerenter, pointerleave, focus and blur listeners to it, so keyboard users get the description on focus without the host writing any handlers.",
    "delayDuration (400ms) stops a tooltip flickering open while the pointer crosses a bar; closeDelay (100ms) gives the pointer time to travel from the anchor into the panel. Both run through the schedule prop, so a host or a test can replace setTimeout with its own clock.",
    "Only Escape closes without a pointer or focus change. A press outside is declined on purpose, because the press belongs to whatever the user aimed at.",
    "The panel is portalled to the layer root and position: fixed. placement is a preference: it flips when there is no room, and data-placement reports the side actually used.",
    "While the tooltip is open, the trigger's aria-describedby points at the bubble's generated id; it is removed again on close.",
    "A tooltip holds no interactive content and no tabindex: there is no focus trap and no initial focus. Use HoverCard or Popover when the panel must be reached with the keyboard.",
    "open makes the tooltip controlled: the component reports every open change through onOpenChange and a host that ignores it will leave the panel in the host's state, not the component's.",
  ],
  examples: [
    {
      id: "tooltip-basic",
      title: "Basic",
      description:
        "Hover or focus the button to open after 400ms; leaving or blurring closes after 100ms. While the bubble is open, the button's aria-describedby points at it.",
      render() {
        return (
          <div className="row">
            <Tooltip>
              <TooltipTrigger>
                <button type="button">Save</button>
              </TooltipTrigger>
              <TooltipContent>Saves your changes to this document</TooltipContent>
            </Tooltip>
            <p className="muted">Hover or focus Save, then press Escape while it is open.</p>
          </div>
        );
      },
    },
    {
      id: "tooltip-instant",
      title: "No delay, placed to the right",
      description:
        "delayDuration and closeDelay are props, not constants: setting both to zero opens and closes immediately. placement=\"right\" is a preference that flips when the viewport has no room.",
      render() {
        return (
          <div className="row">
            <Tooltip placement="right" delayDuration={0} closeDelay={0}>
              <TooltipTrigger>
                <button type="button">Formatting help</button>
              </TooltipTrigger>
              <TooltipContent>F2 opens the formatting panel</TooltipContent>
            </Tooltip>
          </div>
        );
      },
    },
    {
      id: "tooltip-controlled",
      title: "Controlled",
      description:
        "open puts the host in charge. The host buttons open and close it without a pointer, and hover, focus and Escape report their changes through onOpenChange so the host can apply them.",
      render() {
        const [open, setOpen] = useState(false);
        return (
          <div className="row">
            <Tooltip open={open} onOpenChange={setOpen}>
              <TooltipTrigger>
                <button type="button">Autosave</button>
              </TooltipTrigger>
              <TooltipContent>Autosave keeps a copy every 30 seconds</TooltipContent>
            </Tooltip>
            <div className="row">
              <button type="button" onClick={() => setOpen(true)}>
                Open from the host
              </button>
              <button type="button" onClick={() => setOpen(false)}>
                Close from the host
              </button>
              <p className="muted" data-log>
                open: {String(open)}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      id: "tooltip-open-at-mount",
      title: "Open at mount",
      description:
        "defaultOpen opens the uncontrolled tooltip with no gesture, which is what a documentation page needs to show a state. The panel still waits for the anchor to exist before it takes a placement.",
      render() {
        return (
          <div className="row">
            <Tooltip placement="bottom" defaultOpen>
              <TooltipTrigger>
                <button type="button">Export</button>
              </TooltipTrigger>
              <TooltipContent>Writes a PDF next to the original file</TooltipContent>
            </Tooltip>
          </div>
        );
      },
    },
    {
      id: "tooltip-compound",
      title: "Reporting open changes",
      description:
        "onOpenChange reports each open change the trigger's hover and focus produce, with no delay here so the log follows the pointer.",
      render() {
        const [log, setLog] = useState("closed");
        return (
          <div className="stack">
            <div className="row">
              <Tooltip delayDuration={0} onOpenChange={(open) => setLog(open ? "open" : "closed")}>
                <TooltipTrigger>
                  <button type="button">Keyboard shortcuts</button>
                </TooltipTrigger>
                <TooltipContent>Press ? to list every shortcut</TooltipContent>
              </Tooltip>
            </div>
            <p data-log className="muted">
              tooltip: {log}
            </p>
          </div>
        );
      },
    },
  ],
};
