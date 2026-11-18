import type { JSX } from "react";
import type { Experiment } from "../types";
import { BoardReadout, BoardStage, ToolBar } from "./support/board-chrome";
import { boardRenderer } from "./support/board-paint";
import { isConnectorElement, KIND_HUE, traitsOf, shapeFor, type BoardElement } from "./support/board-model";
import { useBoardSession } from "./support/use-board-session";

// Text on the board: the Text tool places a box, and the words are the element's own.
//
// Pressing T and clicking the board makes a 160 × 32 text box and opens the editor on it at once. The
// textarea is laid over the box at the camera's scale, and the paint draws the words from the box's top
// left, wrapped inside it. Ctrl/⌘+Enter commits the words; Escape cancels and leaves nothing behind.
// The corner handles of a selected text box resize its width, and the words wrap to the new width.
//
// The opening text sits to the right, at x ≥ 200, so the top-left corner stays free for the tool.

/** Two long paragraphs to open with. Both sit to the right, clear of the corner the tool presses. */
function textOpening(): BoardElement[] {
  return [
    {
      id: "t1",
      order: "a",
      kind: "text",
      hue: KIND_HUE.text,
      text: "A text element is a box and its words. The words wrap inside the box, and the box is what the engine culls and hit-tests by.",
      bounds: { x: 200, y: 60, width: 320, height: 120 },
    },
    {
      id: "t2",
      order: "b",
      kind: "text",
      hue: KIND_HUE.text,
      text: "Drag a corner handle to change the width: the words re-wrap, and the paint follows the box that the engine already has.",
      bounds: { x: 200, y: 230, width: 320, height: 120 },
    },
  ];
}

export function TextExperiment(): JSX.Element {
  const session = useBoardSession<BoardElement>({
    opening: textOpening,
    renderer: boardRenderer,
    shape: shapeFor,
    traits: traitsOf,
    isConnector: isConnectorElement,
    idPrefix: "tx",
    initialLog: "press T, then click the board to write",
    noContextLog: "no 2d context here: the board needs a browser",
  });

  // The element under edit, and how many characters its textarea holds right now: the readout is
  // current while typing, because the textarea asks for a sync on every input.
  const editingId = session.editing();
  const characters = editingId === undefined ? 0 : (session.textareaRef.current?.value.length ?? 0);

  return (
    <div data-example="canvas-text" className="board-root">
      <ToolBar session={session} />
      <BoardStage session={session} label="A text board. Choose Text, then click the board and type." />
      <BoardReadout session={session}>
        <span data-example="text-editing">
          {editingId === undefined ? "no text open" : "editing " + editingId + ", " + String(characters) + " characters"}
        </span>
      </BoardReadout>
      <p className="board-hint">
        T then click to place a box and type · Ctrl/⌘+Enter commits the words · Escape cancels and leaves nothing ·
        drag a corner handle of a selected box to change its width
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "canvas-text",
  group: "canvas",
  title: "Text you type onto the board",
  blurb: "A text box opens for typing where you click; the words wrap inside it and commit as the element's own text.",
  tryThis: [
    "Click Text, then the board: a box opens with a caret; type, and the readout counts the characters as you go.",
    "Press Ctrl/⌘+Enter: the words commit and paint from the box's top-left, wrapped to its width.",
    "Click Text, click the board, type a few words and press Escape: nothing is left behind.",
    "Select a text box and drag its corner handle: the words re-wrap to the new width.",
  ],
  uses: ["createTextEditor", "drawTextBlock", "createCanvasSession", "memoryDocument"],
  Component: TextExperiment,
};
