import { useState } from "react";
import { ScrollArea } from "@ui-kit/react";
import type { Child } from "@ui-kit/core";
import type { ComponentDoc } from "../types";

/**
 * The component's children are core descriptions, not JSX: the React wrapper
 * places the instance's own element and the component builds its tree from the
 * description type. A plain paragraph per row keeps the content readable.
 */
const rows = (count: number): Child[] =>
  Array.from({ length: count }, (_, index) => ({
    tag: "p",
    children: ["Row " + (index + 1) + " — enough text to overflow the viewport."],
  }));

/** One unbreakable token per row, so the line is wider than the region. */
const wideRows = (count: number): Child[] =>
  Array.from({ length: count }, (_, index) => ({
    tag: "p",
    children: ["row-" + (index + 1) + "-" + "0123456789".repeat(4)],
  }));

export const doc: ComponentDoc = {
  name: "scroll-area",
  title: "Scroll area",
  description:
    "A region with a custom scrollbar: the browser still scrolls, and the component describes that scroll with its own bars, so the native chrome can be hidden. Use it where the platform scrollbar does not fit the design and the content needs a bounded box.",
  keyboard: [
    { keys: "Tab", does: "Focuses the scrolling region; the next Tab reaches the horizontal thumb, then the vertical one, when that axis overflows." },
    { keys: "ArrowUp / ArrowDown", does: "Scrolls a vertical or both-axes region by a tenth of the viewport." },
    { keys: "ArrowLeft / ArrowRight", does: "Scrolls a horizontal or both-axes region by a tenth of the viewport." },
    { keys: "PageUp / PageDown", does: "Scrolls by one viewport on the vertical axis." },
    { keys: "Home / End", does: "Jumps to the start or the end of every axis the orientation allows." },
    { keys: "Home / End on a thumb", does: "Jumps that one axis to its start or end; the arrow keys step it by a tenth of the viewport." },
  ],
  notes: [
    "The viewport keeps overflow: auto and the native scrollbars are hidden with scrollbar-width: none. The bars are siblings marked data-scrollbar with a data-thumb inside, and they have no default paint: a host styles them.",
    "Both bars are always rendered and carry the hidden attribute when their axis is excluded or the content fits. A hidden bar also takes its thumb out of the tab order.",
    "onScroll reports once per animation frame, after the browser has settled the position, so a momentum burst is one report and not one per event.",
    "The region is a focusable element (role=region, tabindex=0) and only becomes a named landmark when label is passed; the viewport gets a generated id that both thumbs reference with aria-controls.",
    "The host sizes the region. Height and width are what make the content overflow, and only overflowing content produces a visible bar.",
  ],
  examples: [
    {
      id: "scroll-area-vertical",
      title: "Vertical scroll",
      description:
        "A bounded region with more content than fits. The reported offset comes from onScroll, once per frame.",
      render() {
        const [log, setLog] = useState("no scroll yet");
        return (
          <div className="stack">
            <div style={{ height: 180, width: 260 }}>
              <ScrollArea
                label="Activity log"
                children={rows(24)}
                onScroll={(position) => setLog("scrolled to " + Math.round(position.y) + "px")}
              />
            </div>
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "scroll-area-horizontal",
      title: "Horizontal scroll",
      description:
        "orientation=horizontal hides the vertical axis and gives the horizontal one a thumb. The rows below are single unbreakable tokens, so they are wider than the region.",
      render() {
        return (
          <div style={{ width: 280 }}>
            <ScrollArea label="Wide data" orientation="horizontal" children={wideRows(8)} />
          </div>
        );
      },
    },
    {
      id: "scroll-area-both",
      title: "Both axes",
      description:
        "orientation=both renders a bar per axis, with the bottom padding keeping the last row clear of the horizontal bar.",
      render() {
        return (
          <div style={{ height: 180, width: 260 }}>
            <ScrollArea label="Code sample" orientation="both" scrollbarSize={12} children={wideRows(18)} />
          </div>
        );
      },
    },
    {
      id: "scroll-area-fits",
      title: "Content that fits",
      description:
        "When the content is shorter than the region there is nothing to scroll: both bars stay in the DOM but are hidden, and the readout says where the scroll is.",
      render() {
        const [log, setLog] = useState("at rest");
        return (
          <div className="stack">
            <div style={{ height: 140, width: 260 }}>
              <ScrollArea
                label="Short content"
                children={rows(2)}
                onScroll={(position) => setLog("x " + position.x + ", y " + position.y)}
              />
            </div>
            <p data-log>{log}</p>
          </div>
        );
      },
    },
  ],
};
