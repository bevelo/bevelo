import { Button, Sheet } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "sheet",
  title: "Sheet",
  description:
    "A dialog-family panel that comes from an edge, rests at the places it was given, follows a finger and hands a pull to its own scroll body before taking it. The layer, focus trap, inertness, Escape and focus hand-back are the dialog family's; the detents and the drag are the popups foundation's.",
  notes: [
    "A sheet is a modal dialog: while open it traps focus, makes the page inert and closes on Escape. onDismiss reports why it closed ('escape-key', 'outside-press', 'close-press', 'drag' or 'imperative'), so the host can tell a flick from a button.",
    "detents is where it can rest. A number up to 1 is a fraction of the axis, above 1 is pixels, and 'content' is the sheet's own measured size. Detents are capped by the content, merged within a pixel and stripped of zeros by the foundation, not by this component.",
    "expandOnScroll=true is the half-height behaviour: a pull away from closing grows the sheet before its body scrolls. false is the list-first behaviour, where the body scrolls immediately.",
    "The grabber is rendered only while it can do something — more than one detent, or a way to close — and it carries handleLabel so a screen reader hears what dragging does.",
    "side is physical (bottom, top, left, right), not logical. A bottom sheet on a phone and a right sheet on a desktop are the same component with a different side.",
    "Reduced motion is honoured through the foundation's deliberate policy; pass reducedMotion to pin the answer in a test or in an embedded surface.",
  ],
  examples: [
    {
      id: "sheet-bottom",
      title: "Bottom sheet",
      description:
        "The common mobile case: a panel from the bottom edge on the dialog family's modal layer. Escape, an outside press and the close button all close it.",
      render() {
        return (
          <Sheet label="Filters" description="Narrow the results below." defaultOpen>
            <div className="stack">
              <Button label="Apply filters" />
            </div>
          </Sheet>
        );
      },
    },
    {
      id: "sheet-detents",
      title: "Two detents",
      description:
        "Half and full height. A pull grows the sheet to the next place before its body takes the scroll, which is what a map or a feed needs.",
      render() {
        return (
          <Sheet
            label="Details"
            detents={[0.5, 1]}
            defaultDetent={0}
            expandOnScroll
            description="Pull up for the full details."
          >
            <div className="stack">
              <span>The body takes the scroll once the sheet is at its tallest place.</span>
            </div>
          </Sheet>
        );
      },
    },
    {
      id: "sheet-side",
      title: "From the side",
      description:
        "side=right for a desktop panel. It is the same component on the same layer; only the edge and the axis of the drag change.",
      render() {
        return (
          <Sheet label="Notifications" side="right" description="Three unread.">
            <div className="stack">
              <span>A merged pull request.</span>
              <span>A new comment on a page.</span>
            </div>
          </Sheet>
        );
      },
    },
  ],
};
