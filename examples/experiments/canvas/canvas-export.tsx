import { useReducer, useState, type JSX } from "react";
import { renderToBitmap, renderToSvg } from "@bevelo/canvas";
import type { Experiment } from "../types";
import { BoardReadout, BoardStage, ToolBar } from "./support/board-chrome";
import { boardRenderer } from "./support/board-paint";
import {
  inset,
  isConnectorElement,
  KIND_HUE,
  outset,
  SHADOW_KINDS,
  SHADOW_SPILL,
  shapeFor,
  traitsOf,
  type BoardElement,
} from "./support/board-model";
import { downloadDataUrl } from "./support/download";
import { useBoardSession } from "./support/use-board-session";

// Shadow, opacity and export: three ways to change what a shape paints, and one way to get it out.
//
// The shadow is two single-field writes. The flag goes first, then the bounds that must carry the spill:
// outset on the way up, inset on the way down. The renderer grows its inset by the same spill, so the
// geometric box keeps its size and the paint stays inside `bounds`, where the engine culls and dirties.
//
// The opacity slider writes the selected element's opacity field and reads it back from the document.
// Export renders the document, never the selection outline: the PNG is what the board holds, not what
// the screen shows. The SVG export runs the same renderer into a recording context, so both pictures
// come from one paint path.

/** The opening sticky: one card at the right of the board, so the shadow has room to fall. */
function exportOpening(): BoardElement[] {
  return [
    {
      id: "card",
      order: "a",
      kind: "sticky",
      hue: KIND_HUE.sticky,
      text: "Sticky",
      bounds: { x: 380, y: 100, width: 240, height: 240 },
    },
  ];
}

export function ExportExperiment(): JSX.Element {
  const [exported, setExported] = useState<string | null>(null);
  const [exportedSvg, setExportedSvg] = useState<string | null>(null);
  // The slider is a controlled input over the document, so a write that changes it re-renders this board
  // at once, rather than waiting for the hook's batched update.
  const [, rerender] = useReducer((count: number) => count + 1, 0);

  const session = useBoardSession<BoardElement>({
    opening: exportOpening,
    renderer: boardRenderer,
    shape: shapeFor,
    traits: traitsOf,
    isConnector: isConnectorElement,
    idPrefix: "ex",
    initialLog: "click the sticky to select it, then toggle its shadow or change its opacity",
    noContextLog: "no 2d context here: the board needs a browser",
  });

  const id = session.selectedIds[0];
  const first = id === undefined ? undefined : session.document.get(id);
  /** Whether the shadow toggle applies to the selection: a stroke or a label has no spill to carry. */
  const shadowSupported = first !== undefined && SHADOW_KINDS.has(first.kind);
  /** The slider reads the first selected element's opacity, as the writes do. */
  const opacity = first?.opacity ?? 1;

  /** Flips the first selected element's shadow, as two single-field writes. */
  const toggleShadow = (): void => {
    if (id === undefined || first === undefined) {
      session.setLog("select an element to toggle its shadow");
      return;
    }
    if (!SHADOW_KINDS.has(first.kind)) {
      session.setLog("the shadow paints on the shape kinds only — a " + first.kind + " has no spill to carry");
      return;
    }
    const on = first.shadow !== true;
    session.document.set(id, "shadow", on);
    session.document.set(id, "bounds", on ? outset(first.bounds, SHADOW_SPILL) : inset(first.bounds, SHADOW_SPILL));
    session.setLog("shadow " + (on ? "on" : "off") + " for " + id + " — bounds carry the spill");
  };

  /** Writes the first selected element's opacity field. */
  const changeOpacity = (value: number): void => {
    if (id === undefined) {
      session.setLog("select an element to change its opacity");
      return;
    }
    session.document.set(id, "opacity", value);
    rerender();
  };

  /** Renders the whole document to a standalone PNG, then hands it to the browser as a download. */
  const exportPng = (): void => {
    try {
      // An open edit is written first, so the bitmap has the text being typed.
      session.commitEdit();
      const rendered = renderToBitmap({
        document: session.view(),
        renderer: session.renderer,
        padding: 16,
        background: "#141416",
      });
      setExported(rendered.dataUrl);
      downloadDataUrl(rendered.dataUrl, "canvas-export.png");
      session.setLog(
        "exported " + String(rendered.width) + "×" + String(rendered.height) + " png of " + String(session.document.ids().length) + " elements",
      );
    } catch (error) {
      // An empty board has no bounds to render; the message names it instead of throwing.
      session.setLog("export failed: " + (error instanceof Error ? error.message : String(error)));
    }
  };

  /** Renders the same document through the same renderer into an SVG, then downloads and shows it. */
  const exportSvg = (): void => {
    try {
      session.commitEdit();
      const rendered = renderToSvg({
        document: session.view(),
        renderer: session.renderer,
        padding: 16,
        background: "#141416",
      });
      const dataUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(rendered.svg);
      setExportedSvg(dataUrl);
      downloadDataUrl(dataUrl, "canvas-export.svg");
      session.setLog(
        "exported " + String(rendered.width) + "×" + String(rendered.height) + " svg of " + String(session.document.ids().length) + " elements",
      );
    } catch (error) {
      session.setLog("svg export failed: " + (error instanceof Error ? error.message : String(error)));
    }
  };

  return (
    <div data-example="canvas-export" className="board-root">
      <ToolBar session={session}>
        <div className="board-tools">
          <button
            type="button"
            className="board-tool"
            aria-label="Toggle the selected element's shadow"
            title={shadowSupported ? undefined : "the shadow paints on the shape kinds — a stroke or a label has no spill to carry"}
            disabled={!shadowSupported}
            onClick={toggleShadow}
          >
            Shadow
          </button>
          <label className="board-tool">
            Opacity
            <input
              data-example="board-opacity"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={opacity}
              aria-label="Opacity of the selected element"
              onChange={(event) => changeOpacity(Number(event.target.value))}
            />
          </label>
          <button type="button" className="board-tool" onClick={exportPng}>
            Export PNG
          </button>
          <button type="button" className="board-tool" onClick={exportSvg}>
            Export SVG
          </button>
        </div>
      </ToolBar>

      <BoardStage session={session} label="An export board. Select the sticky, then shadow, fade or export it." />
      <BoardReadout session={session} />
      {exported !== null && (
        <img data-example="board-export" className="board-export" src={exported} alt="The board exported as a PNG bitmap" width={220} />
      )}
      {exportedSvg !== null && (
        <img data-example="board-export-svg" className="board-export" src={exportedSvg} alt="The board exported as an SVG" width={220} />
      )}
      <p className="board-hint">
        Click the sticky to select it · Shadow toggles its drop shadow (the bounds grow by the spill) · the opacity
        slider fades the selection · Export PNG and Export SVG render the document, without the selection outline
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "canvas-export",
  group: "canvas",
  title: "Shadows, opacity and a PNG or SVG export",
  blurb: "A shadow is a bounds change as well as a flag; the export renders the document, never the selection.",
  tryThis: [
    "Click the sticky to select it, then press Shadow: the bounds grow by the shadow's spill, so the engine never clips it.",
    "Drag the opacity slider: the card fades, and the readout's paint cost follows.",
    "Press Export PNG: the picture is the document, with no selection outline, and it downloads as canvas-export.png.",
    "Press Export SVG: the same document through the same renderer, as vector markup, downloaded as canvas-export.svg.",
  ],
  // The file imports `renderToBitmap` and `renderToSvg`; the rest come through `useBoardSession`, which is what a
  // reader should follow for the session itself.
  uses: ["renderToBitmap", "renderToSvg", "useBoardSession"],
  Component: ExportExperiment,
};
