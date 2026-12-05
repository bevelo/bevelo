import { useState } from "react";
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaCorner,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@bevelo/react";
import type { ReactNode } from "react";
import type { ComponentDoc } from "../types";

const rows = (count: number): ReactNode[] =>
  Array.from({ length: count }, (_, index) => (
    <p key={index}>{"Row " + String(index + 1) + " — enough text to overflow the viewport."}</p>
  ));

/** One unbreakable token per row, so the line is wider than the region. */
const wideRows = (count: number): ReactNode[] =>
  Array.from({ length: count }, (_, index) => (
    <p key={index}>{"row-" + String(index + 1) + "-" + "0123456789".repeat(4)}</p>
  ));

function Scrollbar({ orientation = "vertical" }: { readonly orientation?: "vertical" | "horizontal" }): ReactNode {
  return (
    <ScrollAreaScrollbar orientation={orientation}>
      <ScrollAreaThumb />
    </ScrollAreaScrollbar>
  );
}

export const doc: ComponentDoc = {
  name: "scroll-area",
  title: "Scroll area",
  description:
    "A region with custom scrollbars over a native scroller: the browser still scrolls, so the wheel, touch, keys and find in page work as usual. Use it where the platform scrollbar does not fit the design and the content needs a bounded box.",
  keyboard: [
    { keys: "Tab", does: "Focuses a viewport that scrolls and holds nothing focusable; with links or fields inside, Tab reaches them instead." },
    { keys: "Arrow keys, Page Up / Page Down, Home / End, Space", does: "Scroll the focused viewport natively." },
  ],
  notes: [
    "The viewport is the native scroller; its own scrollbars hide while a ScrollAreaScrollbar is on the page, and stay when there is none.",
    "Scrollbars are hidden from assistive technology and never take focus; pressing the track pages toward the pointer, Alt with a press jumps there.",
    "The root carries data-overflow-x/y, data-at-start/end and data-scrolling, and how far the content reaches past each edge as --scroll-area-overflow-y-start and its siblings.",
    "type decides when each scrollbar gets data-visible: hover (the default), scroll, auto or always.",
  ],
  examples: [
    {
      id: "scroll-area-vertical",
      title: "Vertical scroll",
      description: "A bounded region with more content than fits. The readout follows the viewport's own scroll events.",
      render() {
        const [log, setLog] = useState("no scroll yet");
        return (
          <div className="stack">
            <div style={{ height: 180, width: 260 }}>
              <ScrollArea style={{ height: "100%" }}>
                <ScrollAreaViewport
                  role="region"
                  aria-label="Activity log"
                  style={{ height: "100%" }}
                  onScroll={(event) => setLog("scrolled to " + String(Math.round(event.currentTarget.scrollTop)) + "px")}
                >
                  <ScrollAreaContent>{rows(24)}</ScrollAreaContent>
                </ScrollAreaViewport>
                <Scrollbar />
              </ScrollArea>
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
        "A horizontal scrollbar lets the content grow as wide as it needs. The rows below are single unbreakable tokens, so they are wider than the region.",
      render() {
        return (
          <div style={{ width: 280 }}>
            <ScrollArea type="auto">
              <ScrollAreaViewport role="region" aria-label="Wide data">
                <ScrollAreaContent>{wideRows(8)}</ScrollAreaContent>
              </ScrollAreaViewport>
              <Scrollbar orientation="horizontal" />
            </ScrollArea>
          </div>
        );
      },
    },
    {
      id: "scroll-area-both",
      title: "Both axes",
      description: "A scrollbar per axis; each stops short of the corner where they meet, which ScrollAreaCorner fills.",
      render() {
        return (
          <div style={{ height: 180, width: 260 }}>
            <ScrollArea style={{ height: "100%" }}>
              <ScrollAreaViewport role="region" aria-label="Code sample" style={{ height: "100%" }}>
                <ScrollAreaContent>{wideRows(18)}</ScrollAreaContent>
              </ScrollAreaViewport>
              <Scrollbar />
              <Scrollbar orientation="horizontal" />
              <ScrollAreaCorner />
            </ScrollArea>
          </div>
        );
      },
    },
    {
      id: "scroll-area-fits",
      title: "Content that fits",
      description:
        "When the content is shorter than the region there is nothing to scroll: the scrollbar does not show and the viewport is no tab stop.",
      render() {
        return (
          <div style={{ height: 140, width: 260 }}>
            <ScrollArea style={{ height: "100%" }}>
              <ScrollAreaViewport role="region" aria-label="Short content" style={{ height: "100%" }}>
                <ScrollAreaContent>{rows(2)}</ScrollAreaContent>
              </ScrollAreaViewport>
              <Scrollbar />
            </ScrollArea>
          </div>
        );
      },
    },
  ],
};
