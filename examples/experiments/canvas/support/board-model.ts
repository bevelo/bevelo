// The board element model: what a board element carries, and the policies that turn a tool's intent
// into one. Every board example shares it, so the document's shape and the shape policy have one
// definition instead of one per page.
//
// Nothing here paints. board-paint.ts reads these fields, and the engine never reads them at all.

import { encodeStroke } from "@bevelo/canvas";
import type {
  CanvasConnectorFields,
  ConnectorAnchor,
  ConnectorArrow,
  ConnectorRouting,
  ElementTraits,
  MemoryElement,
  ToolIntent,
} from "@bevelo/canvas";
import type { Point, Rect } from "@bevelo/core";

/** The kinds a board element comes in. The engine never reads this; only the renderer does. */
export type BoardKind = "rect" | "ellipse" | "line" | "ink" | "text" | "sticky" | "connector" | "frame" | "group";

/**
 * What a board element carries beyond the engine's three fields.
 *
 * One record for every kind keeps the document a plain map of fields. The optional fields are the
 * ones a kind needs and the others do not, so a reader can see at a glance what each kind stores.
 */
export interface BoardElement extends MemoryElement {
  readonly kind: BoardKind;
  readonly hue: number;
  /** Stroked kinds: the stroke width. A rect or ellipse is drawn in `bounds` inset by half of it. */
  readonly strokeWidth?: number;
  /** Line only: the two ends, in world units. */
  readonly from?: Point;
  readonly to?: Point;
  /** Ink only: the encoded stroke. Decoded on demand and cached by the renderer. */
  readonly ink?: Uint8Array;
  /** A label painted in the middle of `bounds`, or the words of a text element. */
  readonly text?: string;
  /** 0–1, from an opacity control. The renderer passes it straight through as the style's opacity. */
  readonly opacity?: number;
  /** Whether the demo's shadow is on: the shape kinds only (see SHADOW_KINDS). On means `bounds` includes the spill. */
  readonly shadow?: boolean;
  /** Connector only: the two endpoint ids, the routing and the arrowheads. `bounds` is derived by the session from the endpoints. */
  readonly fromId?: string;
  readonly toId?: string;
  readonly routing?: ConnectorRouting;
  readonly arrow?: ConnectorArrow;
  /**
   * Connector only: where each end attaches on its shape. Absent means the end leaves toward the other
   * shape, as it did before anchors existed. An anchor is stored as a name, never as pixels, so it
   * survives a resize of either shape.
   */
  readonly fromAnchor?: ConnectorAnchor | undefined;
  readonly toAnchor?: ConnectorAnchor | undefined;
  /** Connector only: one line of text drawn on the route's midpoint, with a background. */
  readonly label?: string | undefined;
  /** The container this element sits in (a frame or a group), by id. */
  readonly parentId?: string | undefined;
  /** The turn in radians, clockwise. `bounds` is then the box the turned shape paints in. */
  readonly angle?: number;
  /** The unturned size, written with the angle: a turned box alone does not determine it. */
  readonly w?: number;
  readonly h?: number;
}

/** The hue a new element of each kind gets: fixed, so a new shape reads as the tool that made it. */
export const KIND_HUE: Readonly<Record<BoardKind, number>> = {
  rect: 210,
  ellipse: 335,
  line: 30,
  ink: 30,
  text: 0,
  sticky: 50,
  connector: 0,
  frame: 220,
  group: 0,
};

/**
 * Whether a board element is a connector: the predicate the session and the follower share.
 *
 * The check covers the kind and every field a connector carries, so the type guard holds at runtime
 * as well as in the type. An element that fails it is an endpoint like any other.
 */
export function isConnectorElement(element: BoardElement): element is BoardElement & CanvasConnectorFields {
  return (
    element.kind === "connector" &&
    element.fromId !== undefined &&
    element.toId !== undefined &&
    element.routing !== undefined &&
    element.arrow !== undefined &&
    element.strokeWidth !== undefined
  );
}

/**
 * The traits the host gives each element. Only text takes an edit; every other element is linkable.
 *
 * The session forces connectors to not linkable, whatever this says.
 */
export function traitsOf(element: BoardElement): ElementTraits {
  return { locked: false, editable: element.kind === "text", linkable: true };
}

/**
 * The host's `shape` policy: a tool's intent becomes this board's element.
 *
 * Each branch copies the intent's bounds unchanged. The session compares them field for field and
 * throws if they differ, because the engine culls and dirties by exactly those bounds.
 */
export function shapeFor(intent: ToolIntent, id: string, order: string): BoardElement {
  switch (intent.kind) {
    case "rect":
    case "ellipse":
      return { id, order, kind: intent.kind, hue: KIND_HUE[intent.kind], strokeWidth: intent.strokeWidth, bounds: intent.bounds };
    case "line":
      return {
        id,
        order,
        kind: "line",
        hue: KIND_HUE.line,
        strokeWidth: intent.strokeWidth,
        from: intent.from,
        to: intent.to,
        bounds: intent.bounds,
      };
    case "ink":
      // The element keeps the encoded bytes, which is what makes a stroke cheap to store and to send.
      return {
        id,
        order,
        kind: "ink",
        hue: KIND_HUE.ink,
        strokeWidth: intent.strokeWidth,
        ink: encodeStroke(intent.points),
        bounds: intent.bounds,
      };
    case "text":
      // The text starts empty: the editor opens on it at once, and an edit that ends with no text removes it.
      return { id, order, kind: "text", hue: KIND_HUE.text, text: "", bounds: intent.bounds };
    case "sticky":
      return { id, order, kind: "sticky", hue: KIND_HUE.sticky, text: "Sticky", bounds: intent.bounds };
    case "connector":
      // The session checks the authored fields against the intent, so each one is copied across as it is.
      return {
        id,
        order,
        kind: "connector",
        hue: KIND_HUE.connector,
        fromId: intent.fromId,
        toId: intent.toId,
        routing: intent.routing,
        arrow: intent.arrow,
        strokeWidth: intent.strokeWidth,
        bounds: intent.bounds,
        // The port the end snapped to while it was drawn, when it snapped to one.
        ...(intent.toAnchor === undefined ? {} : { toAnchor: intent.toAnchor }),
      };
    case "frame":
      return { id, order, kind: "frame", hue: KIND_HUE.frame, text: "Frame", bounds: intent.bounds };
    case "group":
      // A group paints nothing; the session derives its bounds from its members.
      return { id, order, kind: "group", hue: KIND_HUE.group, bounds: intent.bounds };
  }
}

/**
 * A rectangle the way the rect tool makes one: the box given, the bounds grown by half its stroke.
 *
 * Examples use this for their opening documents, so an opening shape has the same bounds a drawn
 * one would.
 */
export function openingRect(id: string, order: string, hue: number, box: Rect): BoardElement {
  return { id, order, kind: "rect", hue, strokeWidth: 2, text: "shape " + id, bounds: outset(box, 1) };
}

/**
 * The demo's drop shadow, in world units: a sticky's offset 6, blur 8.
 *
 * Shared by the renderer, which paints it, and by the examples that switch it on.
 */
export const BOARD_SHADOW = { colour: "rgba(15, 18, 26, 0.4)", offsetX: 6, offsetY: 6, blur: 8 } as const;

/**
 * The painted spill of that shadow, per axis: |offset| + blur, plus two units.
 *
 * When a shadow is on, the host folds this into the element's `bounds` (outset on switch-on, inset back
 * on switch-off) and insets the drawn geometry by the same amount, so the geometric box never changes
 * size and everything the shadow paints stays covered by `bounds`, which is what cull and dirty read.
 *
 * The two extra units are a measured margin: Chrome paints a 6/8 shadow one unit past the formula, and
 * without the margin the dirty rect clips a hard edge into the shadow's soft falloff.
 */
export const SHADOW_SPILL = Math.abs(BOARD_SHADOW.offsetX) + BOARD_SHADOW.blur + 2;

/**
 * The kinds the demo shadow is for: the three whose draw case insets the geometry by the spill and
 * carries the shadow in its style. A line or a stroke paints through `placedGeometry`, which fills
 * whatever box it is handed, so an outset `bounds` would stretch the paint instead of making room for
 * a shadow. A text element paints only its laid-out words, which no outset helps.
 */
export const SHADOW_KINDS: ReadonlySet<BoardKind> = new Set<BoardKind>(["rect", "ellipse", "sticky"]);

/** A box grown on every side. */
export function outset(rect: Rect, amount: number): Rect {
  return { x: rect.x - amount, y: rect.y - amount, width: rect.width + amount * 2, height: rect.height + amount * 2 };
}

/** A box shrunk on every side. The inverse of {@link outset}. */
export function inset(rect: Rect, amount: number): Rect {
  return { x: rect.x + amount, y: rect.y + amount, width: rect.width - amount * 2, height: rect.height - amount * 2 };
}
