import { useRef, useState } from "react";
// `Popover`/PopoverTrigger/PopoverContent is the compound React API;
// `PopoverData` is the data-driven wrapper with an anchor callback.
import {
  Popover as PopoverCompound,
  PopoverContent,
  PopoverData as Popover,
  PopoverTrigger,
} from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "popover",
  title: "Popover",
  description:
    "A panel that appears next to an anchor element the host owns. The host keeps the trigger and asks for open, close or toggle; the component owns the panel — one portalled dialog, positioned against the anchor and dismissed by Escape or by a press outside it.",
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
    "Controlled with open, or uncontrolled after defaultOpen. onOpenChange reports every change, including the ones the panel makes itself through Escape or an outside press; close() through the imperative api always works.",
    "The trigger belongs to the host: the component renders only the panel. A press on the anchor is deliberately left to the host's own handler instead of dismissing the panel, so one click cannot close and reopen it.",
    "The panel is role=dialog even when it is not modal, because it holds interactive content a screen reader has to stop at; aria-modal is only claimed when modal is set.",
    "Panel content is a description tree — an array of tag/attrs/children objects — not React children. A React component, including this kit's own Button, cannot be placed inside the panel.",
    "disabled is a veto over opens, not a second trigger: it closes an open panel and refuses open and toggle, while close always works so a panel can never get stuck. It does not disable the host's trigger.",
    "A closed panel stays in the layer root as a hidden dialog with no children. It cannot be focused and holds nothing, but the element itself is still in the DOM.",
    "Positioning belongs to the positioning engine, which writes transform and data-placement onto the panel and re-runs when the anchor or the props change; a stylesheet should set neither.",
    "Popover is the compound API: PopoverTrigger clones the host's element, writes aria-haspopup, aria-expanded and aria-controls onto it, and toggles it before the host's own onClick runs. PopoverData is the equivalent with an anchor callback; its content is also a description tree, so JSX DOM elements convert but a React component cannot be mounted inside the panel either way.",
  ],
  examples: [
    {
      id: "popover-basic",
      title: "Basic",
      description:
        "A host trigger with a controlled panel. Escape or a press anywhere outside closes it, and the log reports which of the two happened.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("nothing opened yet");
        const trigger = useRef<HTMLButtonElement | null>(null);
        return (
          <div className="stack">
            <div className="row">
              <button
                type="button"
                ref={trigger}
                onClick={() => {
                  setOpen(true);
                }}
              >
                Show details
              </button>
            </div>
            <Popover
              open={open}
              label="Delivery details"
              anchor={() => trigger.current ?? undefined}
              onOpenChange={(next) => {
                setOpen(next);
                setLog(next ? "open" : "closed by the user");
              }}
              children={[
                {
                  tag: "p",
                  children: ["Dispatched on Tuesday. Two of the three parcels are on the van."],
                },
                { tag: "a", attrs: { href: "#popover-basic" }, children: ["Track it"] },
              ]}
            />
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
        const [open, setOpen] = useState(false);
        const trigger = useRef<HTMLButtonElement | null>(null);
        return (
          <div className="stack">
            <div className="row">
              <button
                type="button"
                ref={trigger}
                onClick={() => {
                  setOpen(true);
                }}
              >
                Rename project
              </button>
            </div>
            <Popover
              open={open}
              modal
              label="Rename project"
              anchor={() => trigger.current ?? undefined}
              onOpenChange={setOpen}
              children={[
                {
                  tag: "p",
                  children: ["One field, one button, and the page behind cannot be reached."],
                },
                {
                  tag: "input",
                  attrs: {
                    type: "text",
                    "aria-label": "Project name",
                    placeholder: "Quarterly plan",
                  },
                },
                {
                  tag: "button",
                  attrs: { type: "button" },
                  on: {
                    click: () => {
                      setOpen(false);
                    },
                  },
                  children: ["Save and close"],
                },
              ]}
            />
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
        const [open, setOpen] = useState(false);
        const trigger = useRef<HTMLButtonElement | null>(null);
        return (
          <div className="stack">
            <div className="row">
              <button
                type="button"
                ref={trigger}
                onClick={() => {
                  setOpen(true);
                }}
              >
                Open upwards
              </button>
            </div>
            <Popover
              open={open}
              placement="top"
              offset={16}
              label="Above the trigger"
              anchor={() => trigger.current ?? undefined}
              onOpenChange={setOpen}
              children={[
                {
                  tag: "p",
                  children: ["Asked for top with a 16px gap; near the top of the page it flips."],
                },
              ]}
            />
          </div>
        );
      },
    },
    {
      id: "popover-disabled",
      title: "Disabled",
      description:
        "disabled refuses the open instead of toggling it: the trigger still runs its own handler, the panel stays hidden, and onOpenChange is never called.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("no request yet");
        const trigger = useRef<HTMLButtonElement | null>(null);
        return (
          <div className="stack">
            <div className="row">
              <button
                type="button"
                ref={trigger}
                onClick={() => {
                  setOpen(true);
                  setLog("the trigger asked to open");
                }}
              >
                Open a disabled panel
              </button>
            </div>
            <Popover
              open={open}
              disabled
              label="Unavailable"
              anchor={() => trigger.current ?? undefined}
              children={[
                {
                  tag: "p",
                  children: ["This text is never shown while the panel is disabled."],
                },
              ]}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "popover-compound",
      title: "The compound parts",
      description:
        "PopoverTrigger clones the host's button and writes its control state onto it; PopoverContent's JSX becomes the panel's content. The parts add no wrapper, so the trigger is the element the host wrote.",
      render() {
        const [log, setLog] = useState("nothing opened yet");
        return (
          <div className="stack">
            <div className="row">
              <PopoverCompound
                onOpenChange={(next) => setLog(next ? "open" : "closed by the user")}
              >
                <PopoverTrigger>
                  <button type="button">Show delivery details</button>
                </PopoverTrigger>
                <PopoverContent label="Delivery details">
                  <p>Dispatched on Tuesday. Two of the three parcels are on the van.</p>
                  <a href="#popover-compound">Track it</a>
                </PopoverContent>
              </PopoverCompound>
            </div>
            <p data-log>panel: {log}</p>
          </div>
        );
      },
    },
  ],
};
