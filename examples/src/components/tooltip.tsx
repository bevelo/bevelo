import { useRef, useState } from "react";
// `Tooltip`/TooltipTrigger/TooltipContent is the compound React API;
// `TooltipData` is the data-driven wrapper the host drives through its api.
import {
  Tooltip as TooltipCompound,
  TooltipContent,
  TooltipData as Tooltip,
  TooltipTrigger,
} from "@ui-kit/react";
import type { ComponentDoc } from "../types";

/**
 * The part of the instance api these examples use. The component does not watch
 * the anchor, so the host calls show() and hide() from its own pointer and focus
 * handlers — that is the whole contract.
 */
type TooltipHandle = { api: { show(): void; hide(): void } };

export const doc: ComponentDoc = {
  name: "tooltip",
  title: "Tooltip",
  description:
    "A short text label attached to an anchor the host owns. The host calls show() and hide() from pointer and focus handlers; the component owns the delay policy, the portalled panel, the placement and Escape. It never takes focus: a tooltip is a description, and moving focus into one would strand a keyboard user.",
  spec: "APG: Tooltip",
  keyboard: [
    {
      keys: "Escape",
      does: "Closes the open tooltip. It is the only dismissal the component performs without the host asking.",
    },
  ],
  notes: [
    "The component does not listen to the anchor. The example anchors call show() and hide() from onPointerEnter, onPointerLeave, onFocus and onBlur; an anchor that forgets focus leaves keyboard users without the description.",
    "delayDuration (400ms) stops a tooltip flickering open while the pointer crosses a bar; closeDelay (100ms) gives the pointer time to travel from the anchor into the panel. Both run through the schedule prop, so a host or a test can replace setTimeout with its own clock.",
    "Only Escape closes without the host asking. A press outside is declined on purpose, because the press belongs to whatever the user aimed at — which is why the example hides on pointer leave rather than relying on an outside press.",
    "The panel is portalled to the layer root and position: fixed. placement is a preference: it flips when there is no room, and data-placement reports the side actually used.",
    "The text is rendered even while closed, under hidden, so aria-describedby pointing at the panel's id keeps describing the anchor. Pass id when the anchor needs a stable aria-describedby; otherwise an id is generated per instance.",
    "A tooltip holds no interactive content and no tabindex: there is no focus trap and no initial focus. Use HoverCard or Popover when the panel must be reached with the keyboard.",
    "open makes the tooltip controlled: the component reports every open change through onOpenChange and a host that ignores it will leave the panel in the host's state, not the component's.",
    "Tooltip is the compound API: TooltipTrigger clones the host's element and wires pointerenter, pointerleave, focus and Escape itself, so the host writes no show()/hide() calls. TooltipData is the equivalent the host drives through its instance api; both mount the same core tooltip.",
  ],
  examples: [
    {
      id: "tooltip-basic",
      title: "Basic",
      description:
        "Hover or focus the button to open after 400ms; leaving or blurring closes after 100ms. The anchor points aria-describedby at the panel's id, so the text describes it even while the panel is hidden.",
      render() {
        const tip = useRef<TooltipHandle | null>(null);
        const anchor = useRef<HTMLButtonElement | null>(null);
        return (
          <div className="row">
            <button
              ref={anchor}
              type="button"
              aria-describedby="tooltip-save"
              onPointerEnter={() => tip.current?.api.show()}
              onPointerLeave={() => tip.current?.api.hide()}
              onFocus={() => tip.current?.api.show()}
              onBlur={() => tip.current?.api.hide()}
            >
              Save
            </button>
            <Tooltip
              ref={tip}
              id="tooltip-save"
              label="Saves your changes to this document"
              anchor={() => anchor.current ?? undefined}
            />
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
        const tip = useRef<TooltipHandle | null>(null);
        const anchor = useRef<HTMLButtonElement | null>(null);
        return (
          <div className="row">
            <button
              ref={anchor}
              type="button"
              onPointerEnter={() => tip.current?.api.show()}
              onPointerLeave={() => tip.current?.api.hide()}
              onFocus={() => tip.current?.api.show()}
              onBlur={() => tip.current?.api.hide()}
            >
              Formatting help
            </button>
            <Tooltip
              ref={tip}
              label="F2 opens the formatting panel"
              placement="right"
              delayDuration={0}
              closeDelay={0}
              anchor={() => anchor.current ?? undefined}
            />
          </div>
        );
      },
    },
    {
      id: "tooltip-controlled",
      title: "Controlled",
      description:
        "open puts the host in charge. The host button opens it without a pointer, and Escape reports a close through onOpenChange so the host can apply it.",
      render() {
        const tip = useRef<TooltipHandle | null>(null);
        const anchor = useRef<HTMLButtonElement | null>(null);
        const [open, setOpen] = useState(false);
        return (
          <div className="row">
            <button
              ref={anchor}
              type="button"
              aria-describedby="tooltip-controlled"
              onPointerEnter={() => setOpen(true)}
              onPointerLeave={() => setOpen(false)}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
            >
              Autosave
            </button>
            <Tooltip
              ref={tip}
              id="tooltip-controlled"
              label="Autosave keeps a copy every 30 seconds"
              open={open}
              onOpenChange={setOpen}
              anchor={() => anchor.current ?? undefined}
            />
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
        "defaultOpen opens the uncontrollable tooltip with no gesture, which is what a documentation page needs to show a state. The panel still waits for the anchor to exist before it takes a placement.",
      render() {
        const anchor = useRef<HTMLButtonElement | null>(null);
        return (
          <div className="row">
            <button ref={anchor} type="button">
              Export
            </button>
            <Tooltip
              label="Writes a PDF next to the original file"
              placement="bottom"
              defaultOpen
              anchor={() => anchor.current ?? undefined}
            />
          </div>
        );
      },
    },
    {
      id: "tooltip-compound",
      title: "The compound parts",
      description:
        "TooltipTrigger clones the host's button and wires hover, focus and Escape itself; TooltipContent's text becomes the bubble's label. The delay is the tooltip's, and the log reports the open change it produces.",
      render() {
        const [log, setLog] = useState("closed");
        return (
          <div className="stack">
            <div className="row">
              <TooltipCompound
                delayDuration={0}
                onOpenChange={(open) => setLog(open ? "open" : "closed")}
              >
                <TooltipTrigger>
                  <button type="button">Formatting help</button>
                </TooltipTrigger>
                <TooltipContent>F2 opens the formatting panel</TooltipContent>
              </TooltipCompound>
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
