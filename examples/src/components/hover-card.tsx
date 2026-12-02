import { useRef, useState } from "react";
import { HoverCard } from "@bevelo/react";
import { createHoverCardController } from "@bevelo/react/hover-card";
import type { Child } from "@bevelo/core";
import type { ComponentDoc } from "../types";

// Content is a Child[] description tree. It is only rendered while the card is
// open, so there is nothing to keep for the closed state.
function preview(name: string, role: string, note: string): Child[] {
  return [
    { tag: "strong", children: [name] },
    { tag: "p", children: [role] },
    { tag: "p", children: [note] },
  ];
}

export const doc: ComponentDoc = {
  name: "hover-card",
  title: "Hover card",
  description:
    "A richer preview that opens next to an anchor after a hover: a heading, a line or two, maybe an avatar — content, not the single sentence a tooltip holds. It is a dialog for screen readers, but it never takes focus and never makes the page inert, because it is opened by a pointer that cannot press anything.",
  spec: "No APG pattern; rendered as a non-modal dialog",
  keyboard: [
    { keys: "Escape", does: "Closes the card while it is open; the only dismissal the component owns." },
  ],
  notes: [
    "The host owns the anchor and its pointer handlers; show() and hide() on the controller are the whole interaction surface. show() waits openDelay (300ms by default) and hide() waits closeDelay (150ms); a new call cancels the pending one.",
    "Escape closes the card, but an outside press does not: pointer handling is the host's, so a host that opens on hover also closes on pointer leave.",
    "Focus is never moved into the card and nothing becomes inert. That is deliberate — and it means content inside the card is not reachable by keyboard, so a hover card must only carry a preview, never the only way to do something.",
    "The panel is portalled, positioned by the positioning engine against anchor(), and prefers placement, flipping when there is no room. data-placement on the panel says where it landed.",
    "The delays run on the injected schedule prop (setTimeout by default), so a host can share one clock with the tooltip.",
    "children is a description tree (Child[]), like the other overlay components.",
  ],
  examples: [
    {
      id: "hover-card-basic",
      title: "Hover preview",
      description:
        "Pointer enter calls show(), pointer leave calls hide(). The 300ms open delay is what stops a card flashing up while the pointer crosses the trigger.",
      render() {
        const [card] = useState(createHoverCardController);
        const anchor = useRef<HTMLButtonElement | null>(null);
        return (
          <div className="stack">
            <div className="row">
              <button
                ref={anchor}
                type="button"
                onPointerEnter={() => card.show()}
                onPointerLeave={() => card.hide()}
              >
                Ada Lovelace
              </button>
            </div>
            <HoverCard
              controller={card}
              anchor={() => anchor.current ?? undefined}
              label="Ada Lovelace"
              children={preview("Ada Lovelace", "Mathematician", "Wrote the first published algorithm intended for a machine.")}
            />
          </div>
        );
      },
    },
    {
      id: "hover-card-controlled",
      title: "Controlled",
      description:
        "A present open prop makes the card controlled: the pointer handlers still call show() and hide(), but the card only moves when the host writes the reported value back.",
      render() {
        const [open, setOpen] = useState(false);
        const [card] = useState(createHoverCardController);
        const anchor = useRef<HTMLButtonElement | null>(null);
        return (
          <div className="stack">
            <div className="row">
              <button
                ref={anchor}
                type="button"
                onPointerEnter={() => card.show()}
                onPointerLeave={() => card.hide()}
              >
                Grace Hopper
              </button>
            </div>
            <HoverCard
              controller={card}
              open={open}
              onOpenChange={setOpen}
              anchor={() => anchor.current ?? undefined}
              label="Grace Hopper"
              children={preview("Grace Hopper", "Rear admiral, compiler pioneer", "Popularised the term debugging after a moth in a relay.")}
            />
            <p className="muted" data-log>
              {open ? "open (host owns the value)" : "closed (host owns the value)"}
            </p>
          </div>
        );
      },
    },
    {
      id: "hover-card-focus",
      title: "Opened from focus",
      description:
        "A host that also shows the card on focus makes the preview available without a pointer. Escape closes it, and focus stays on the trigger throughout — the card never becomes a place to type.",
      render() {
        const [card] = useState(createHoverCardController);
        const anchor = useRef<HTMLButtonElement | null>(null);
        const [log, setLog] = useState("not shown yet");
        return (
          <div className="stack">
            <div className="row">
              <button
                ref={anchor}
                type="button"
                onPointerEnter={() => card.show()}
                onPointerLeave={() => card.hide()}
                onFocus={() => card.show()}
                onBlur={() => card.hide()}
              >
                Keyboard-reachable trigger
              </button>
            </div>
            <HoverCard
              controller={card}
              anchor={() => anchor.current ?? undefined}
              openDelay={0}
              closeDelay={0}
              label="Preview"
              onOpenChange={(next) => setLog(next ? "opened" : "closed")}
              children={preview("Preview by focus", "No focus is moved", "Tab away and the card goes with it.")}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "hover-card-placement",
      title: "Preferred placement",
      description:
        "placement is a preference, not a promise: the engine flips the card when the preferred side has no room. data-placement on the panel reports where it landed.",
      render() {
        const [card] = useState(createHoverCardController);
        const anchor = useRef<HTMLButtonElement | null>(null);
        return (
          <div className="stack">
            <div className="row">
              <button
                ref={anchor}
                type="button"
                onPointerEnter={() => card.show()}
                onPointerLeave={() => card.hide()}
              >
                Placed above
              </button>
            </div>
            <HoverCard
              controller={card}
              placement="top"
              anchor={() => anchor.current ?? undefined}
              label="Placed above"
              children={preview("Prefers top", "placement=\"top\"", "It flips to the bottom when there is not enough room above.")}
            />
          </div>
        );
      },
    },
  ],
};
