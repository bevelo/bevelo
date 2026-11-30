// Connector labels (midpoint, box, hit) and port snapping (nearestPort, and the connector tool storing
// the snapped anchor).

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  CONNECTOR_LABEL_MAX_CHARS,
  connectorBounds,
  connectorGeometry,
  connectorLabelBox,
  connectorRoute,
  labelHit,
  labelText,
  nearestPort,
  routeMidpoint,
  type CanvasConnectorFields,
} from "../src/connector";
import type { ConnectorPredicate } from "../src/connector";
import { createCanvasSession } from "../src/session";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import type { ToolIntent } from "../src/tool";
import { CONNECTOR_STROKE_WIDTH } from "../src/tools/connector";
import { box, fakeCanvas, pointer, shapeOf, SURFACE } from "./support/recorder";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("routeMidpoint", () => {
  it("is halfway along the route by length", () => {
    expect(routeMidpoint([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toEqual({ x: 5, y: 0 });
    // 10 across then 30 down: halfway is 10 into the second leg.
    expect(routeMidpoint([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 30 }])).toEqual({ x: 10, y: 10 });
  });

  it("answers the first point for a zero-length route, and undefined for none", () => {
    expect(routeMidpoint([{ x: 3, y: 4 }, { x: 3, y: 4 }])).toEqual({ x: 3, y: 4 });
    expect(routeMidpoint([])).toBeUndefined();
  });
});

describe("connectorLabelBox", () => {
  const route = [{ x: 0, y: 0 }, { x: 100, y: 0 }];

  it("is centred on the midpoint and grows with the text", () => {
    const short = connectorLabelBox(route, "ab")!;
    const long = connectorLabelBox(route, "abcdefgh")!;
    expect(short.x + short.width / 2).toBeCloseTo(50);
    expect(short.y + short.height / 2).toBeCloseTo(0);
    expect(long.width).toBeGreaterThan(short.width);
    expect(long.height).toBe(short.height);
  });

  it("is undefined for no label, an empty or blank one, or a non-string", () => {
    expect(connectorLabelBox(route, undefined)).toBeUndefined();
    expect(connectorLabelBox(route, "")).toBeUndefined();
    expect(connectorLabelBox(route, "   ")).toBeUndefined();
    expect(connectorLabelBox(route, 42)).toBeUndefined();
    expect(labelText(null)).toBeUndefined();
  });

  it("caps its width at the longest label it is sized for", () => {
    const capped = connectorLabelBox(route, "x".repeat(CONNECTOR_LABEL_MAX_CHARS))!;
    expect(connectorLabelBox(route, "x".repeat(CONNECTOR_LABEL_MAX_CHARS * 2))!.width).toBe(capped.width);
  });

  it("is hit inside its box and not outside", () => {
    const labelBox = connectorLabelBox(route, "hello")!;
    expect(labelHit(labelBox, { x: 50, y: labelBox.y + 1 })).toBe(true);
    expect(labelHit(labelBox, { x: 50, y: labelBox.y - 1 })).toBe(false);
    expect(labelHit(undefined, { x: 50, y: 0 })).toBe(false);
  });
});

describe("connectorGeometry", () => {
  it("without a label is the line's own box", () => {
    const from = box(0, 0, 10, 10);
    const to = box(100, 0, 10, 10);
    const geometry = connectorGeometry({ routing: "straight", strokeWidth: 2 }, from, to)!;
    expect(geometry.labelBox).toBeUndefined();
    expect(geometry.bounds).toEqual(connectorBounds(connectorRoute("straight", from, to)!, 2));
  });
});

describe("nearestPort", () => {
  const b = box(0, 0, 100, 60);

  it("snaps to the nearest corner or edge midpoint within the threshold", () => {
    expect(nearestPort(b, { x: 97, y: 31 }, 10)?.anchor).toBe("e");
    expect(nearestPort(b, { x: 3, y: 2 }, 10)?.anchor).toBe("nw");
    expect(nearestPort(b, { x: 50, y: 64 }, 10)?.anchor).toBe("s");
  });

  it("snaps to nothing beyond the threshold", () => {
    expect(nearestPort(b, { x: 80, y: 30 }, 10)).toBeUndefined();
  });

  it("snaps to nothing at the centre, even on a box small enough for the threshold to reach a port", () => {
    expect(nearestPort(box(0, 0, 10, 10), { x: 5, y: 5 }, 10)).toBeUndefined();
  });
});

describe("connector tool: port snapping", () => {
  const isConnector: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields =>
    element.kind === "connector";
  const shapeFor = (intent: ToolIntent, id: string, order: string): MemoryElement => {
    if (intent.kind !== "connector") return shapeOf(intent, id, order);
    return {
      id,
      order,
      bounds: intent.bounds,
      kind: "connector",
      fromId: intent.fromId,
      toId: intent.toId,
      routing: intent.routing,
      arrow: intent.arrow,
      strokeWidth: intent.strokeWidth,
      ...(intent.toAnchor === undefined ? {} : { toAnchor: intent.toAnchor }),
    };
  };
  const make = () => {
    const document = memoryDocument<MemoryElement>({
      elements: [
        { id: "a", order: "a", bounds: box(0, 0, 40, 40), kind: "rect" },
        { id: "b", order: "b", bounds: box(100, 0, 60, 40), kind: "rect" },
      ],
    });
    const { canvas, calls } = fakeCanvas();
    let counter = 0;
    const session = createCanvasSession<MemoryElement>({
      document,
      renderer: { draw() {} },
      canvas,
      newId: () => `k${(counter += 1)}`,
      shape: shapeFor,
      isConnector,
    });
    session.tools.use("connector");
    return { session, document, calls };
  };

  it("stores the port the end was released near, and routes the stored box to it", () => {
    const { session, document } = make();
    session.pointer("down", pointer(20, 20), SURFACE);
    session.pointer("move", pointer(128, 3), SURFACE);
    session.pointer("up", pointer(128, 3), SURFACE);
    const made = document.get("k1");
    expect(made?.toAnchor).toBe("n");
    const route = connectorRoute("straight", box(0, 0, 40, 40), box(100, 0, 60, 40), { to: "n" })!;
    expect(made?.bounds).toEqual(connectorBounds(route, CONNECTOR_STROKE_WIDTH));
    expect(route[1]).toEqual({ x: 130, y: 0 });
  });

  it("snaps from just outside the element's box", () => {
    const { session, document } = make();
    session.pointer("down", pointer(20, 20), SURFACE);
    session.pointer("move", pointer(95, 20), SURFACE);
    session.pointer("up", pointer(95, 20), SURFACE);
    expect(document.get("k1")?.toId).toBe("b");
    expect(document.get("k1")?.toAnchor).toBe("w");
  });

  it("leaves the end unset on a release near the centre", () => {
    const { session, document } = make();
    session.pointer("down", pointer(20, 20), SURFACE);
    session.pointer("up", pointer(130, 20), SURFACE);
    expect(document.get("k1")?.toId).toBe("b");
    expect(document.get("k1")?.toAnchor).toBeUndefined();
  });

  it("marks the ports of the hovered element in the overlay while drawing", () => {
    const { session, calls } = make();
    session.pointer("down", pointer(20, 20), SURFACE);
    session.pointer("move", pointer(128, 3), SURFACE);
    calls.length = 0;
    session.engine.invalidate();
    session.engine.paint();
    const arcs = calls.filter((call) => call.call === "arc");
    expect(arcs.length).toBe(8);
    session.pointer("cancel", pointer(128, 3), SURFACE);
  });
});

describe("session: a connector's label is part of its hit area", () => {
  it("a press on the label hits the connector, away from its line", () => {
    const isConnector: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields =>
      element.kind === "connector";
    const from = box(0, 0, 40, 40);
    const to = box(200, 0, 40, 40);
    const document = memoryDocument<MemoryElement>({
      elements: [
        { id: "a", order: "a", bounds: from, kind: "rect" },
        { id: "b", order: "b", bounds: to, kind: "rect" },
        {
          id: "c",
          order: "c",
          bounds: box(0, 0, 1, 1),
          kind: "connector",
          fromId: "a",
          toId: "b",
          routing: "straight",
          arrow: "end",
          strokeWidth: 2,
          label: "a label",
        },
      ],
    });
    const { canvas } = fakeCanvas();
    const session = createCanvasSession<MemoryElement>({
      document,
      renderer: { draw() {} },
      canvas,
      newId: () => "n",
      shape: shapeOf,
      isConnector,
    });
    const labelBox = session.connectorGeometry("c")!.labelBox!;
    // On the label's lower edge band: further from the line than the line's own hit reach.
    const onLabel = { x: 120, y: labelBox.y + labelBox.height - 1 };
    expect(onLabel.y).toBeGreaterThan(20 + 1 + 4);
    expect(session.engine.hitAt(onLabel)).toBe("c");
    expect(session.engine.hitAt({ x: 120, y: labelBox.y + labelBox.height + 6 })).toBeUndefined();
    session.destroy();
  });
});
