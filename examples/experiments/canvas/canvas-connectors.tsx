import type { JSX } from "react";
import { connectorBounds, connectorRoute } from "@ui-kit/canvas";
import type { ConnectorArrow, ConnectorRouting } from "@ui-kit/canvas";
import type { Experiment } from "../types";
import { BoardReadout, BoardStage, ToolBar } from "./support/board-chrome";
import { boardRenderer } from "./support/board-paint";
import { isConnectorElement, openingRect, shapeFor, traitsOf, type BoardElement } from "./support/board-model";
import { useBoardSession, type BoardSession } from "./support/use-board-session";

// Connectors: a line that joins two shapes and follows them when they move.
//
// The connector tool (C) joins two shapes by a drag from one to the other. The host's predicate says
// which elements are connectors, and the same predicate goes to the follower, so a connector's bounds are
// rewritten whenever an endpoint moves. The Route and Arrow buttons write the connector's own fields; the
// bounds follow in the same batch, because the follower sees the write.
//
// The board opens with two rectangles and one straight connector between them. The space below is left
// for the tool, so a second connector can be drawn without first moving anything.

/** The arrowheads the Arrow button cycles through, in order, on the selected connector. */
const ARROW_CYCLE: readonly ConnectorArrow[] = ["end", "both", "start", "none"];

/** The opening pair and the line between them: two rectangles, and a straight connector from one to the other. */
function connectorOpening(): BoardElement[] {
  const left = openingRect("ca", "a", 210, { x: 60, y: 260, width: 50, height: 80 });
  const right = openingRect("cb", "b", 335, { x: 130, y: 260, width: 50, height: 80 });
  const route = connectorRoute("straight", left.bounds, right.bounds);
  if (route === undefined) return [left, right];
  const strokeWidth = 2;
  return [
    left,
    right,
    {
      id: "cc",
      order: "c",
      kind: "connector",
      hue: 0,
      fromId: "ca",
      toId: "cb",
      routing: "straight",
      arrow: "end",
      strokeWidth,
      bounds: connectorBounds(route, strokeWidth),
    },
  ];
}

/** The connector the selection's first element is, when it is one. */
function selectedConnector(session: BoardSession<BoardElement>) {
  const id = session.selectedIds[0];
  const element = id === undefined ? undefined : session.document.get(id);
  return element !== undefined && isConnectorElement(element) ? element : undefined;
}

export function ConnectorsExperiment(): JSX.Element {
  const session = useBoardSession<BoardElement>({
    opening: connectorOpening,
    renderer: boardRenderer,
    shape: shapeFor,
    traits: traitsOf,
    isConnector: isConnectorElement,
    idPrefix: "cn",
    initialLog: "press C, then drag from one shape to another",
    noContextLog: "no 2d context here: the board needs a browser",
  });

  const connector = selectedConnector(session);

  /** Flips the selected connector between straight and elbow routing. The bounds follow the route. */
  const toggleRouting = (): void => {
    if (connector === undefined) {
      session.setLog("select a connector to change its routing");
      return;
    }
    const routing: ConnectorRouting = connector.routing === "straight" ? "elbow" : "straight";
    session.document.set(connector.id, "routing", routing);
    session.setLog("routing " + routing + " for " + connector.id + " — its bounds follow the route");
  };

  /** Steps the selected connector's arrowheads through ARROW_CYCLE. */
  const cycleArrow = (): void => {
    if (connector === undefined) {
      session.setLog("select a connector to change its arrowheads");
      return;
    }
    const arrow = ARROW_CYCLE[(ARROW_CYCLE.indexOf(connector.arrow) + 1) % ARROW_CYCLE.length] ?? "end";
    session.document.set(connector.id, "arrow", arrow);
    session.setLog("arrow " + arrow + " for " + connector.id);
  };

  return (
    <div data-example="canvas-connectors" className="board-root">
      <ToolBar session={session}>
        <div className="board-tools">
          <button
            type="button"
            className="board-tool"
            title="Elbow or straight routing for the selected connector"
            disabled={connector === undefined}
            onClick={toggleRouting}
          >
            Route: {connector?.routing ?? "straight"}
          </button>
          <button
            type="button"
            className="board-tool"
            title="Which ends of the selected connector carry an arrowhead"
            disabled={connector === undefined}
            onClick={cycleArrow}
          >
            Arrow: {connector?.arrow ?? "end"}
          </button>
        </div>
      </ToolBar>

      <BoardStage session={session} label="A connector board. Draw a connector between two shapes, then drag one of them." />
      <BoardReadout session={session}>
        <span data-example="connector-ends">
          {connector === undefined
            ? "select a connector to read its ends"
            : "connector " + connector.fromId + " → " + connector.toId + ", " + connector.routing + ", arrow " + connector.arrow}
        </span>
      </BoardReadout>
      <p className="board-hint">
        Press C, then drag from one shape to another to join them · Route bends the selected connector · Arrow steps
        its arrowheads · drag an end and the line follows · V select · R rectangle · Escape cancels
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "canvas-connectors",
  group: "canvas",
  title: "Connectors that follow their shapes",
  blurb: "A line joins two shapes, follows them when they move, and bends or takes arrowheads on request.",
  tryThis: [
    "Press C and drag from one rectangle to another: a line joins them, and the readout names both ends.",
    "Drag one of the joined shapes: the line moves with it, because the follower rewrites the connector's bounds.",
    "Select the connector and press Route: the same two ends, drawn as an elbow instead of a straight line.",
    "Select the connector and press Arrow: the arrowheads step through end, both, start and none.",
  ],
  uses: ["connectorRoute", "connectorBounds", "drawConnector", "followConnectors", "createCanvasSession", "memoryDocument"],
  Component: ConnectorsExperiment,
};
