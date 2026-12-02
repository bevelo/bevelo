import { useRef, type JSX } from "react";
import { encodeStroke, hasPressure, strokeBounds } from "@bevelo/canvas";
import type { InkPoint } from "@bevelo/canvas";
import type { Experiment } from "../types";
import { BoardReadout, BoardStage, ToolBar } from "./support/board-chrome";
import { boardRenderer, pointsOf } from "./support/board-paint";
import { isConnectorElement, openingRect, shapeFor, traitsOf, KIND_HUE, type BoardElement } from "./support/board-model";
import { useBoardSession } from "./support/use-board-session";

// A board on the canvas engine, driven by the session's tool registry.
//
// The board is the plainest host: a document it opens with, the ten default tools, and a camera. The
// hook makes the session; this file supplies the four things a host decides:
//
//  - **Its opening document.** Three rectangles and one stroke, so the board is not empty.
//  - **Its shape policy.** `shapeFor` turns a tool's intent into this board's element (support/board-model).
//  - **Its paint.** `boardRenderer` is one `switch` over the board's kinds (support/board-paint).
//  - **Its words.** The log lines a press, a reset or a stroke writes, and the first line on the readout.
//
// What to try: click the board, then press R and drag for a rectangle, or drag a shape, draw with the
// pen, Escape to cancel a gesture or clear the selection, scroll to pan, Ctrl+wheel to zoom. The shadow,
// the opacity and the export have their own boards: canvas-export. Connectors, text and images do too.

/** A few shapes and one stroke to open with, so the board is not empty. */
function opening(): BoardElement[] {
  const elements: BoardElement[] = [
    openingRect("s1", "a", 210, { x: 60, y: 60, width: 160, height: 90 }),
    openingRect("s2", "b", 335, { x: 280, y: 130, width: 120, height: 120 }),
    openingRect("s3", "c", 155, { x: 120, y: 250, width: 90, height: 90 }),
  ];
  // A stroke drawn at load: an arc with a little wobble, so the smoothing has something to smooth and
  // the box padding has something to include.
  const points: InkPoint[] = [];
  for (let index = 0; index < 60; index += 1) {
    const t = index / 59;
    points.push({
      x: 450 + Math.cos(t * Math.PI * 1.2) * 70 + Math.sin(index * 1.9) * 1.2,
      y: 250 + Math.sin(t * Math.PI * 1.2) * 60,
    });
  }
  const pen = 4;
  elements.push({
    id: "ink1",
    order: "d",
    kind: "ink",
    hue: KIND_HUE.ink,
    strokeWidth: pen,
    ink: encodeStroke(points),
    bounds: strokeBounds(points, pen),
  });
  return elements;
}

export function BoardExperiment(): JSX.Element {
  // The ink log is written from the document's change stream, which the session creates after this
  // render. The ref carries the session's setLog to it once the hook has returned.
  const setLogRef = useRef<(message: string) => void>(() => undefined);

  const session = useBoardSession<BoardElement>({
    opening,
    renderer: boardRenderer,
    shape: shapeFor,
    traits: traitsOf,
    isConnector: isConnectorElement,
    idPrefix: "el",
    initialLog: "drag a shape, or pick a tool and draw",
    noContextLog: "no 2d context here: the board needs a browser",
    // Synchronous, inside each write: a committed stroke is reported on its add, not on the pointer-up,
    // so the message names what the document actually received.
    onChange: (change, document) => {
      if (change.kind !== "add") return;
      for (const id of change.ids) {
        const element = document.get(id);
        if (element?.kind !== "ink" || element.ink === undefined) continue;
        const points = pointsOf(element.ink);
        // A stroke stored with pressure paints as a variable-width outline; the log says which it is.
        const kind = hasPressure(points) ? ", with pressure" : "";
        setLogRef.current("stroke committed: " + String(element.ink.length) + " bytes, " + String(points.length) + " points" + kind);
      }
    },
    // After a pointer event reaches the session: a press on a selected element drags it, and a press on
    // empty space sweeps a marquee. The tool's own gesture is the session's; the words are this board's.
    onForward: (phase, view) => {
      if (phase !== "down" || view.tool !== "select") return;
      view.setLog(
        view.selectedIds.length > 0
          ? "dragging " + view.selectedIds.join(", ") + " — the move is a document write"
          : "nothing there: sweeping a marquee",
      );
    },
  });
  setLogRef.current = session.setLog;

  /** Removes every element and clears the overlay. */
  const clear = (): void => {
    session.clear();
    session.setLog("cleared");
  };

  /** Puts the opening document back, at 100%. */
  const reset = (): void => {
    session.reset();
    session.setLog("reset: " + String(session.document.ids().length) + " elements");
  };

  return (
    <div data-example="canvas-board" className="board-root">
      <ToolBar session={session}>
        <div className="board-tools">
          <button type="button" className="board-tool" onClick={() => session.zoomBy(1.25)}>
            Zoom in
          </button>
          <button type="button" className="board-tool" onClick={() => session.zoomBy(0.8)}>
            Zoom out
          </button>
          <button type="button" className="board-tool" onClick={session.recentre}>
            Home
          </button>
          <button type="button" className="board-tool" onClick={reset}>
            Reset
          </button>
          <button type="button" className="board-tool" onClick={clear}>
            Clear
          </button>
        </div>
      </ToolBar>

      <BoardStage session={session} label="A drawing board. Choose a tool, then drag or draw on the board." />
      <BoardReadout session={session} />
      <p className="board-hint">
        Click the board, then V select · P pen · R rectangle · O ellipse · L line · H pan · E eraser · T text
        · S sticky · C connector (drag from one shape to another) · Enter edits a selected text, Ctrl/⌘+Enter
        ends the edit · Escape cancels or clears · Delete removes the selection · a lone selection grows
        corner handles to resize · scroll to pan · Ctrl/⌘+wheel to zoom
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "canvas-board",
  group: "canvas",
  title: "A board on the canvas engine",
  blurb: "Shapes, ink and a camera over one document: a drag is a write, and a frame paints only what changed.",
  tryThis: [
    "Drag a shape: the readout says how many dirty rects the move cost — the old box, the new one and the outline.",
    "Click the board, then press R and drag: the preview is the tool's overlay, and the rectangle commits on release.",
    "Switch to Pen and draw: the stroke commits as bytes, and the readout names the cost.",
    "Select a single shape: corner handles appear; drag one to resize, and the edges clamp instead of flipping.",
    "Press S or click Sticky to drop a card — it is selected at once, so its handles are already there.",
    "Scroll to pan and Ctrl+wheel to zoom: the camera is the gesture foundation's answer, not the engine's.",
  ],
  // What this file itself imports, not what the shared hook brings in: a reader who follows an
  // entry here should land on a call in this file. The hook's own surface is `useBoardSession`.
  uses: ["encodeStroke", "hasPressure", "strokeBounds", "useBoardSession"],
  Component: BoardExperiment,
};
