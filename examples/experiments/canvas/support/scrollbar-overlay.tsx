// The scrollbars, painted over a surface. A track and a thumb per axis, each an absolutely positioned box.
//
// The geometry comes from scrollbar.ts and is already in CSS pixels, so this component only places it.
// It does not handle pointers: the surface does, and asks scrollbarHit where a press landed, so a press
// on a bar never reaches the board's pan.

import { Fragment, type CSSProperties, type JSX } from "react";
import type { Rect } from "@bevelo/core";
import type { ScrollAxis, ScrollbarLayout } from "./scrollbar";

function boxStyle(rect: Rect): CSSProperties {
  return { left: rect.x, top: rect.y, width: rect.width, height: rect.height };
}

function bars(layout: ScrollbarLayout): ScrollAxis[] {
  const list: ScrollAxis[] = [];
  if (layout.x !== undefined) list.push(layout.x);
  if (layout.y !== undefined) list.push(layout.y);
  return list;
}

/** The bars of a layout, as boxes inside the surface they are placed in. An empty layout draws nothing. */
export function ScrollbarOverlay({ layout }: { readonly layout: ScrollbarLayout }): JSX.Element {
  return (
    <>
      {bars(layout).map((bar) => (
        <Fragment key={bar.axis}>
          <div className="canvas-scrollbar" data-scroll-axis={bar.axis} data-part="track" style={boxStyle(bar.track)} />
          <div className="canvas-scrollbar-thumb" data-scroll-axis={bar.axis} data-part="thumb" style={boxStyle(bar.thumb)} />
        </Fragment>
      ))}
    </>
  );
}
