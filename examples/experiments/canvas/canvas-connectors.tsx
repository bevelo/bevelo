import type { JSX } from "react";
import { connectorBounds, connectorGeometry, connectorRoute } from "@bevelo/canvas";
import type { ConnectorAnchor, ConnectorArrow, ConnectorRouting } from "@bevelo/canvas";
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
// Two more fields shape the line. Route picks its form: straight, a curve, or an elbow. From and To pick
// where each end attaches: the centre, a corner, or the midpoint of an edge. An anchor is a name, not a
// pixel offset, so it stays on its edge when the shape is resized. The follower and the paint read the
// same anchors, so the drawn line and its stored bounds agree.
//
// A fourth routing, elbow-avoid, steps around the shapes in its way. The session lists the elements
// around the two ends, routes around them, and re-routes when one of them moves. A connector also takes
// a label, set in the Label field, drawn on the route's midpoint and counted in its bounds and hit area.
// While the tool draws, the end snaps to the nearest corner or edge midpoint of the shape under the
// pointer; the readout names the anchor it stored.
//
// The board opens with two rectangles and one straight connector between them, and on the right a
// labelled elbow-avoid connector that steps over a wall between its two shapes. The space at the top
// is left for the tool, so a second connector can be drawn without first moving anything.

/** The forms the Route button cycles through, in order: the straight line, the curve, and the elbow. */
const ROUTE_CYCLE: readonly ConnectorRouting[] = ["straight", "curved", "elbow", "elbow-avoid"];

/** The arrowheads the Arrow button cycles through, in order, on the selected connector. */
const ARROW_CYCLE: readonly ConnectorArrow[] = ["end", "both", "start", "none"];

/** The named anchors a select offers: a shape's centre, its four corners, and the midpoint of each edge. */
const NAMED_ANCHORS = ["centre", "nw", "ne", "se", "sw", "n", "e", "s", "w"] as const;

type NamedAnchor = (typeof NAMED_ANCHORS)[number];

/** The options of an anchor select, grouped the way the select shows them. */
const ANCHOR_GROUPS: readonly { readonly label: string; readonly options: readonly (readonly [NamedAnchor, string])[] }[] = [
  { label: "Centre", options: [["centre", "centre"]] },
  {
    label: "Corners",
    options: [
      ["nw", "north-west"],
      ["ne", "north-east"],
      ["se", "south-east"],
      ["sw", "south-west"],
    ],
  },
  {
    label: "Edge midpoints",
    options: [
      ["n", "north"],
      ["e", "east"],
      ["s", "south"],
      ["w", "west"],
    ],
  },
];

/**
 * The opening pair and the line between them: two rectangles, and a straight connector from one to the other.
 *
 * The line is routed once here, so its bounds are the ones the follower would write for the same route.
 */
function connectorOpening(): BoardElement[] {
  const left = openingRect("ca", "a", 210, { x: 60, y: 260, width: 50, height: 80 });
  const right = openingRect("cb", "b", 335, { x: 130, y: 260, width: 50, height: 80 });
  const route = connectorRoute("straight", left.bounds, right.bounds);
  if (route === undefined) return [left, right];
  const strokeWidth = 2;
  return [
    ...avoidOpening(),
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

/** The wall the avoiding connector steps over: a shape with no words, so its interior holds only its fill. */
const WALL_BOX = { x: 500, y: 270, width: 40, height: 130 } as const;

/** The label the avoiding connector opens with. */
const AVOID_LABEL = "over the wall";

/**
 * Two shapes with a wall between them, joined by a labelled elbow-avoid connector.
 *
 * Its bounds are solved here with the same function the session derives them with, wall included.
 */
function avoidOpening(): BoardElement[] {
  const left = openingRect("da", "d", 160, { x: 380, y: 300, width: 60, height: 50 });
  const right = openingRect("db", "e", 160, { x: 620, y: 300, width: 60, height: 50 });
  const wall: BoardElement = { id: "dw", order: "f", kind: "rect", hue: 0, strokeWidth: 2, bounds: WALL_BOX };
  const strokeWidth = 2;
  const geometry = connectorGeometry({ routing: "elbow-avoid", strokeWidth, label: AVOID_LABEL }, left.bounds, right.bounds, [wall.bounds]);
  return [
    left,
    right,
    wall,
    {
      id: "dc",
      order: "g",
      kind: "connector",
      hue: 0,
      fromId: "da",
      toId: "db",
      routing: "elbow-avoid",
      arrow: "end",
      strokeWidth,
      label: AVOID_LABEL,
      bounds: geometry?.bounds ?? { x: 0, y: 0, width: 1, height: 1 },
    },
  ];
}

/** The connector the selection's first element is, when it is one. */
function selectedConnector(session: BoardSession<BoardElement>) {
  const id = session.selectedIds[0];
  const element = id === undefined ? undefined : session.document.get(id);
  return element !== undefined && isConnectorElement(element) ? element : undefined;
}

/** The named anchor an end shows: its own when it names one, the centre when it is unset or a point. */
function namedAnchor(anchor: ConnectorAnchor | undefined): NamedAnchor {
  return typeof anchor === "string" ? anchor : "centre";
}

/** One anchor select: a labelled `<select>` styled as a toolbar control, disabled with no connector selected. */
function AnchorSelect({
  label,
  example,
  value,
  disabled,
  onPick,
}: {
  readonly label: string;
  readonly example: string;
  readonly value: NamedAnchor;
  readonly disabled: boolean;
  readonly onPick: (anchor: NamedAnchor) => void;
}): JSX.Element {
  return (
    <label className="board-tool board-anchor" title={label + " end: where the line attaches on its shape"}>
      <span>{label}</span>
      <select
        data-example={example}
        aria-label={label + " anchor"}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const next = NAMED_ANCHORS.find((name) => name === event.target.value);
          if (next !== undefined) onPick(next);
        }}
      >
        {ANCHOR_GROUPS.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.options.map(([name, words]) => (
              <option key={name} value={name}>
                {words}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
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

  /** Steps the selected connector through ROUTE_CYCLE. The bounds follow the route. */
  const cycleRouting = (): void => {
    if (connector === undefined) {
      session.setLog("select a connector to change its routing");
      return;
    }
    const routing = ROUTE_CYCLE[(ROUTE_CYCLE.indexOf(connector.routing) + 1) % ROUTE_CYCLE.length] ?? "straight";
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

  /** Attaches one end of the selected connector to a named anchor. The follower sees the write and re-routes. */
  const pickAnchor = (field: "fromAnchor" | "toAnchor", anchor: NamedAnchor): void => {
    if (connector === undefined) {
      session.setLog("select a connector to change where it attaches");
      return;
    }
    session.document.set(connector.id, field, anchor);
    const end = field === "fromAnchor" ? "from" : "to";
    session.setLog(end + " anchor " + anchor + " for " + connector.id + " — the line re-attaches");
  };

  /** Writes the selected connector's label. An empty field removes it. */
  const setLabel = (text: string): void => {
    if (connector === undefined) return;
    session.document.set(connector.id, "label", text === "" ? undefined : text);
    session.setLog(text === "" ? "label cleared on " + connector.id : "label for " + connector.id + " — its bounds grow to hold it");
  };

  return (
    <div data-example="canvas-connectors" className="board-root">
      <ToolBar session={session}>
        <div className="board-tools">
          <button
            type="button"
            className="board-tool"
            title="Straight, curved or elbow routing for the selected connector"
            disabled={connector === undefined}
            onClick={cycleRouting}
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
          <AnchorSelect
            label="From"
            example="connector-from"
            value={namedAnchor(connector?.fromAnchor)}
            disabled={connector === undefined}
            onPick={(anchor) => pickAnchor("fromAnchor", anchor)}
          />
          <AnchorSelect
            label="To"
            example="connector-to"
            value={namedAnchor(connector?.toAnchor)}
            disabled={connector === undefined}
            onPick={(anchor) => pickAnchor("toAnchor", anchor)}
          />
          <label className="board-tool board-anchor" title="A label drawn on the selected connector's midpoint">
            <span>Label</span>
            <input
              type="text"
              data-example="connector-label"
              aria-label="Connector label"
              value={connector?.label ?? ""}
              disabled={connector === undefined}
              onChange={(event) => setLabel(event.target.value)}
            />
          </label>
        </div>
      </ToolBar>

      <BoardStage session={session} label="A connector board. Draw a connector between two shapes, then drag one of them." />
      <BoardReadout session={session}>
        <span data-example="connector-ends">
          {connector === undefined
            ? "select a connector to read its ends"
            : "connector " +
              connector.fromId +
              " → " +
              connector.toId +
              ", " +
              connector.routing +
              ", arrow " +
              connector.arrow +
              ", from " +
              namedAnchor(connector.fromAnchor) +
              " to " +
              namedAnchor(connector.toAnchor) +
              (connector.label === undefined ? "" : ", label " + JSON.stringify(connector.label))}
        </span>
      </BoardReadout>
      <p className="board-hint">
        Press C, then drag from one shape to another to join them; release near a corner or edge midpoint and the end
        snaps to it · Route cycles straight, curved, elbow and elbow-avoid · Label names the selected line · From and To
        attach an end to the centre, a corner or an edge midpoint · Arrow steps its arrowheads · drag an end and the line
        follows · V select · R rectangle · Escape cancels
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "canvas-connectors",
  group: "canvas",
  title: "Connectors that follow their shapes",
  blurb:
    "A line joins two shapes, follows them when they move, attaches at a chosen point on each, and bends into a curve or an elbow on request.",
  tryThis: [
    "Press C and drag from one rectangle to another: a line joins them, and the readout names both ends.",
    "Drag one of the joined shapes: the line moves with it, because the follower rewrites the connector's bounds.",
    "Select the connector, set From and To to s (the bottom edge of each shape), then press Route until it reads curved: the line dips under both shapes.",
    "Press Route again for an elbow, or set the ends to a corner: the same connector attaches at a different point.",
    "Select the connector and press Arrow: the arrowheads step through end, both, start and none.",
    "Drag the red wall on the right: the elbow-avoid connector re-routes around it, and goes straight once it is out of the way.",
    "Type in Label with a connector selected: the text sits on the line's midpoint, and a click on it selects the connector.",
    "Press C and release near the top edge of a shape: the end snaps to its midpoint, and the readout says to n.",
  ],
  uses: ["connectorRoute", "connectorBounds", "connectorGeometry", "drawConnector", "drawConnectorLabel", "deriveConnectors", "createCanvasSession", "memoryDocument"],
  Component: ConnectorsExperiment,
};
