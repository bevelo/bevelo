// The board's chrome: the stage the canvas sits in, the tool buttons, and the readout. Every board
// example renders these, so the markup and the data-example names the gate reads are defined once.
//
// The chrome reads a session and calls its methods. It owns no state: the hook owns that.

import type { JSX, ReactNode } from "react";
import type { CanvasElement } from "@bevelo/canvas";
import type { BoardSession } from "./use-board-session";

/** The words each registered tool wears. The registry knows the ids; the words are the host's. */
export const TOOL_LABELS: Readonly<Record<string, string>> = {
  select: "Select",
  pen: "Pen",
  rect: "Rectangle",
  ellipse: "Ellipse",
  line: "Line",
  pan: "Pan",
  eraser: "Eraser",
  text: "Text",
  sticky: "Sticky",
  connector: "Connector",
  frame: "Frame",
  lasso: "Lasso",
};

/** The toolbar: one button per registered tool, pressed on the active one, then the example's own controls. */
export function ToolBar<E extends CanvasElement>({
  session,
  children,
}: {
  readonly session: BoardSession<E>;
  readonly children?: ReactNode;
}): JSX.Element {
  return (
    <div className="board-toolbar">
      <div className="board-tools" role="group" aria-label="Tool">
        {session.tools.map((id) => (
          <button
            key={id}
            type="button"
            className="board-tool"
            aria-pressed={session.tool === id}
            data-active={session.tool === id ? "true" : undefined}
            onClick={() => session.pickTool(id)}
          >
            {TOOL_LABELS[id] ?? id}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

/**
 * The canvas and the text editor's textarea, in one stage.
 *
 * The textarea is placed by the editor and hidden between edits. It asks for a sync on input, so a
 * readout that shows the words being typed stays current.
 */
export function BoardStage<E extends CanvasElement>({
  session,
  label,
}: {
  readonly session: BoardSession<E>;
  /** The canvas's accessible name: what the board is for. */
  readonly label: string;
}): JSX.Element {
  return (
    <div className="board-stage">
      <canvas
        ref={session.canvasRef}
        className="board-canvas"
        data-example="board-surface"
        tabIndex={0}
        role="application"
        aria-label={label}
        data-tool={session.tool}
        onPointerDown={session.pointer.onPointerDown}
        onPointerMove={session.pointer.onPointerMove}
        onPointerUp={session.pointer.onPointerUp}
        onPointerCancel={session.pointer.onPointerCancel}
      />
      <textarea
        ref={session.textareaRef}
        className="board-text-editor"
        data-example="board-text-editor"
        aria-label="Edit the text of the selected element"
        spellCheck={false}
        onInput={() => session.sync()}
      />
    </div>
  );
}

/** The readout: the zoom, the last frame's paint cost, the selection and the log. Children go after them. */
export function BoardReadout<E extends CanvasElement>({
  session,
  children,
}: {
  readonly session: BoardSession<E>;
  readonly children?: ReactNode;
}): JSX.Element {
  const selected = session.selectedIds.join(", ");
  return (
    <div className="board-readout">
      <span>
        <output data-example="board-zoom">{session.zoom}%</output> zoom
      </span>
      <span>
        last frame: <output data-example="board-drawn">{session.frame.drawn}</output> drawn in{" "}
        <output data-example="board-rects">{session.frame.rects}</output> dirty rect(s)
      </span>
      <span>{selected === "" ? "nothing selected" : "selected " + selected}</span>
      <span data-example="board-log">{session.log}</span>
      {children}
    </div>
  );
}
