import { useRef, useState } from "react";
import {
  Button,
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "popover",
  title: "Popover",
  description:
    "A panel that appears next to an anchor element the host owns. The host writes the trigger; the component owns the panel — one portalled dialog, positioned against the anchor and dismissed by Escape or by a press outside it.",
  keyboard: [
    {
      keys: "Escape",
      does: "Closes the topmost open panel and claims the key, so a host shortcut behind it does not fire as well.",
    },
    {
      keys: "Tab",
      does: "Wraps inside the panel while modal is on; without modal it moves on to the next focusable element on the page.",
    },
    {
      keys: "Shift+Tab",
      does: "Wraps backwards from the first tabbable item while modal is on.",
    },
  ],
  notes: [
    "Controlled with open, or uncontrolled after defaultOpen. onOpenChange reports every change, including the ones the panel makes itself through Escape or an outside press.",
    "PopoverTrigger clones the host's element, writes aria-haspopup, aria-expanded and aria-controls onto it, and toggles the panel before the host's own onClick runs. A press on the trigger is left to that toggle instead of dismissing the panel, so one click cannot close and reopen it.",
    "The panel is role=dialog even when it is not modal, because it holds interactive content a screen reader has to stop at; aria-modal is only claimed when modal is set.",
    "Panel content is React content: the panel renders a content slot and the adapter portals PopoverContent's children into it, so a kit component such as Button keeps its own state and handlers inside the panel.",
    "PopoverContent takes an anchor when the panel should be positioned against an element other than the trigger; the host then owns the open value and opens the panel from its own control.",
    "A closed panel stays in the layer root as a hidden dialog with no children. It cannot be focused and holds nothing, but the element itself is still in the DOM.",
    "Positioning belongs to the positioning engine, which writes transform and data-placement onto the panel and re-runs when the anchor or the props change; a stylesheet should set neither.",
  ],
  examples: [
    {
      id: "popover-basic",
      title: "Basic",
      description:
        "A host trigger with a controlled panel. Escape or a press anywhere outside closes it, and the log reports the change.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("nothing opened yet");
        return (
          <div className="stack">
            <div className="row">
              <Popover
                open={open}
                onOpenChange={(next) => {
                  setOpen(next);
                  setLog(next ? "open" : "closed by the user");
                }}
              >
                <PopoverTrigger>
                  <button type="button">Show details</button>
                </PopoverTrigger>
                <PopoverContent label="Delivery details">
                  <p>Dispatched on Tuesday. Two of the three parcels are on the van.</p>
                  <a href="#popover-basic">Track it</a>
                </PopoverContent>
              </Popover>
            </div>
            <p data-log>panel: {log}</p>
          </div>
        );
      },
    },
    {
      id: "popover-modal",
      title: "Modal",
      description:
        "modal moves focus into the panel, traps Tab inside it, makes the page behind inert and locks scrolling; closing restores focus to the trigger. The panel has to hold something focusable to receive focus.",
      render() {
        return (
          <div className="row">
            <Popover modal>
              <PopoverTrigger>
                <button type="button">Rename project</button>
              </PopoverTrigger>
              <PopoverContent label="Rename project">
                <p>One field, one button, and the page behind cannot be reached.</p>
                <input type="text" aria-label="Project name" placeholder="Quarterly plan" />
                <PopoverClose>Save and close</PopoverClose>
              </PopoverContent>
            </Popover>
          </div>
        );
      },
    },
    {
      id: "popover-placement",
      title: "Placement and offset",
      description:
        "placement asks for a side and offset sets the gap to the anchor in pixels. The engine flips the panel to the opposite side when there is no room, so placement is a preference rather than a promise.",
      render() {
        return (
          <div className="row">
            <Popover placement="top" offset={16}>
              <PopoverTrigger>
                <button type="button">Open upwards</button>
              </PopoverTrigger>
              <PopoverContent label="Above the trigger">
                <p>Asked for top with a 16px gap; near the top of the page it flips.</p>
              </PopoverContent>
            </Popover>
          </div>
        );
      },
    },
    {
      id: "popover-anchor",
      title: "Anchored to another element",
      description:
        "PopoverContent's anchor positions the panel against an element the host owns, here a status line, while a separate host button opens it through the controlled open value.",
      render() {
        const [open, setOpen] = useState(false);
        const status = useRef<HTMLParagraphElement | null>(null);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setOpen(true)}>
                Explain the status
              </button>
            </div>
            <p ref={status} className="muted">
              Status: two of three parcels delivered
            </p>
            <Popover open={open} onOpenChange={setOpen} placement="bottom-start">
              <PopoverContent label="Status details" anchor={() => status.current}>
                <p>The third parcel is held at the depot until Thursday.</p>
              </PopoverContent>
            </Popover>
          </div>
        );
      },
    },
    {
      id: "popover-compound",
      title: "The compound parts",
      description:
        "PopoverTrigger clones the host's button and writes its control state onto it; PopoverTitle, PopoverDescription and PopoverClose render inside the panel next to any React content, including a kit Button. The parts add no wrapper, so the trigger is the element the host wrote.",
      render() {
        const [log, setLog] = useState("nothing opened yet");
        return (
          <div className="stack">
            <div className="row">
              <Popover onOpenChange={(next) => setLog(next ? "open" : "closed")}>
                <PopoverTrigger>
                  <button type="button">Show delivery details</button>
                </PopoverTrigger>
                <PopoverContent>
                  <PopoverTitle>Delivery details</PopoverTitle>
                  <PopoverDescription>
                    Dispatched on Tuesday. Two of the three parcels are on the van.
                  </PopoverDescription>
                  <div className="row">
                    <Button onClick={() => setLog("tracking opened")}>Track it</Button>
                    <PopoverClose>Close</PopoverClose>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <p data-log>panel: {log}</p>
          </div>
        );
      },
    },
  ],
};
