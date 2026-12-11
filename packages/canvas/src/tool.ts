// The tool contract: what a tool is, what it receives with an event, and what it may ask for.
//
// A tool turns pointer and key input into document writes, selection changes and camera moves.
// It never paints the document (the engine does) and never keeps the context it was handed: the
// session builds one per event, so a tool that held on to it would be reading a camera and a
// document that have since moved on.
//
// Three rules shape the types below, and each one is enforced rather than documented:
//
// 1. A tool writes through `ctx.document` and `ctx.create`, and changes selection only through
//    `ctx.select`. Selection is session state; it is never an element field and never an insert.
// 2. A tool may hit-test and move the camera, but it cannot paint or destroy the engine. The
//    `ToolEngine` type is a `Pick` of the engine, so a member added to the engine later is not
//    visible to tools unless someone adds it here.
// 3. An overlay comes as a pair. A tool that paints an overlay must say where it paints, so the
//    engine repaints that area and not the window. `CanvasTool` makes `drawOverlay` without
//    `overlayBounds` a compile error, which is the case that otherwise fails only at runtime.
//
// @experimental — may change in any minor release.

import type { ResolvedSelectionStyle } from "./compose";
import type { ResizeHandle } from "./resize";
import type { Point, Rect } from "./surface";
import type { Camera, CanvasDocument, CanvasEditableDocument, CanvasElement } from "./types";
import type { CanvasEngine } from "./engine";
import type { InkPoint } from "./draw";
import type { ConnectorAnchor, ConnectorArrow, ConnectorRouting } from "./connector";
import type { CanvasStructure, ContainerKind } from "./structure";
import type { RotationView } from "./rotation";

/**
 * Pointer input. `world` is derived by the session from the camera at the moment of the event.
 *
 * `button` is the DOM button index; the tools in this package act on the primary button (0) only.
 */
export interface CanvasPointerEvent {
  /** World units. */
  readonly world: { readonly x: number; readonly y: number };
  /** CSS pixels on the surface, for hit tests and screen-constant thresholds. */
  readonly screen: { readonly x: number; readonly y: number };
  readonly pointerId: number;
  readonly button: number;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  /**
   * The DOM pressure, 0..1, when the host passed one. A mouse reports 0.5 while a button is down and
   * a pen its real pressure, so a tool that draws with it reads `pointerType` before trusting it.
   */
  readonly pressure?: number | undefined;
  /** The DOM pointer type ("mouse", "pen", "touch"), when the host passed one. */
  readonly pointerType?: string | undefined;
  /** Milliseconds, from the DOM event when the host passes it: lets a tool tell a double press. */
  readonly time?: number | undefined;
}

/** Keyboard input. `key` is the DOM KeyboardEvent.key value. Delivered only by the host from the focused canvas. */
export interface CanvasKeyEvent {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

/**
 * What a tool asks the host to create. The kit names the gesture's geometry; the host's `shape`
 * builder names the element. `bounds` is what the tool computed: it covers every painted pixel,
 * stroke included, and always has positive width and height. `box` is the geometric box a rect or
 * ellipse outlines, inset from `bounds` by strokeWidth/2 on each side, so the host can draw the
 * shape without recomputing it. A sticky's `at` is its top-left corner: the card is fixed-size,
 * so a press carries no drag geometry. An ink intent's points carry `pressure` only when it varies
 * along the stroke; such a stroke is drawn as an outline, and its `bounds` are the outline's
 * (`strokeBounds(points, strokeWidth, true)`).
 */
export type ToolIntent =
  | { readonly kind: "rect" | "ellipse"; readonly box: Rect; readonly strokeWidth: number; readonly bounds: Rect }
  | { readonly kind: "line"; readonly from: Point; readonly to: Point; readonly strokeWidth: number; readonly bounds: Rect }
  | { readonly kind: "ink"; readonly points: readonly InkPoint[]; readonly strokeWidth: number; readonly bounds: Rect }
  | { readonly kind: "text"; readonly at: Point; readonly bounds: Rect }
  | { readonly kind: "sticky"; readonly at: Point; readonly bounds: Rect }
  /** A frame: a container with its own box, drawn by the frame tool. */
  | { readonly kind: "frame"; readonly bounds: Rect }
  /**
   * A group around existing elements, made by `session.group()`. `bounds` is the members' union;
   * the session derives a group's bounds from its members, so the stored value is a placeholder.
   */
  | { readonly kind: "group"; readonly memberIds: readonly string[]; readonly bounds: Rect }
  /**
   * A connector between two existing elements. The endpoints, routing, arrow and stroke width are
   * the connector's authored fields; `bounds` is the box of the straight route, the value
   * derived connector view (connector-derive.ts) computes for it. The session checks the host's element against all six.
   */
  | {
      readonly kind: "connector";
      readonly fromId: string;
      readonly toId: string;
      readonly routing: ConnectorRouting;
      readonly arrow: ConnectorArrow;
      readonly strokeWidth: number;
      readonly bounds: Rect;
      /** The port the end snapped to while it was drawn. Absent when it snapped to none. */
      readonly toAnchor?: ConnectorAnchor | undefined;
    };

/** The selection as readers see it. Ids that no longer resolve are never returned. */
export interface SelectionView {
  /** Selected ids that still resolve, in selection order. */
  ids(): readonly string[];
  has(id: string): boolean;
}

/**
 * What the host says an element may do, as the tool layer reads it.
 *
 * Three answers, each about the element and not about the gesture: `locked` elements are not moved,
 * resized or selected by handle; `editable` elements take a text edit; `linkable` elements may be a
 * connector endpoint. The session derives `linkable` itself, so a connector is never linkable
 * whatever the host returns for it.
 */
export interface ElementTraits {
  readonly locked: boolean;
  readonly editable: boolean;
  readonly linkable: boolean;
  /** Whether the element is a group or a frame (structure.ts). Absent for ordinary elements. */
  readonly container?: ContainerKind | undefined;
  /** Whether resize handles are offered. The session sets it false for connectors, whose box is derived. */
  readonly resizable?: boolean | undefined;
  /**
   * Which of the eight resize handles a lone selected element offers, when not all of them: a text
   * box that only widens offers `["e", "w"]`. Several selected elements always get all eight.
   */
  readonly handles?: readonly ResizeHandle[] | undefined;
  /**
   * The elements a drag of this one moves in its place. The session sets a connector's two ends, so
   * dragging a connector carries the boxes it joins and its own derived box follows them.
   */
  readonly carries?: readonly string[] | undefined;
  /**
   * Fields of the element that hold a point in world units, moved by a drag of the element along with
   * what it carries: a connector's free ends.
   */
  readonly points?: readonly string[] | undefined;
  /**
   * Whether the selection outline is drawn round the element. A host that marks the selection its own
   * way, such as a connector's end dots, turns it off. Absent means drawn.
   */
  readonly outlined?: boolean | undefined;
}

/** What overlays and tools may read. The document is read-only here. */
export interface ToolView<T extends CanvasElement = CanvasElement> {
  readonly document: CanvasDocument<T>;
  readonly camera: Camera;
  readonly selection: SelectionView;
  /** The traits of an element, as the session resolves them: the host's answer, with `linkable` false for connectors. */
  traits(element: T): ElementTraits;
  /** Groups and frames. Every query answers "no parent" when the host gave no parent field. */
  readonly structure: CanvasStructure;
  /** The host's rotation policy, or `undefined` when elements do not rotate. */
  readonly rotation?: RotationView<T> | undefined;
  /** Alignment snapping for drags, or `undefined` when it is off. */
  readonly snap?: SnapView | undefined;
  /** The session's selection style; `undefined` means the defaults. */
  readonly selectionStyle?: ResolvedSelectionStyle | undefined;
}

/** What a dragging tool needs for alignment snapping. */
export interface SnapView {
  /** The snapping distance in screen pixels. */
  readonly thresholdPx: number;
  /** The boxes a drag can align to: every element except the excluded ids, connectors and groups. */
  targets(excluded: ReadonlySet<string>): readonly Rect[];
  /** A grid spacing in world units, when the grid is on. */
  readonly grid?: number | undefined;
  /** Whether equal spacing between neighbours is snapped. */
  readonly spacing: boolean;
}

/** Narrowed engine handle: tools can hit-test and move the camera, but cannot paint or destroy. */
export type ToolEngine<T extends CanvasElement = CanvasElement> = Pick<
  CanvasEngine<T>,
  "hitAt" | "hitTargetAt" | "camera" | "setCamera" | "invalidateRect"
>;

/** Everything a tool gets with an event. */
export interface ToolContext<T extends CanvasElement = CanvasElement> extends ToolView<T> {
  readonly document: CanvasEditableDocument<T>;
  readonly engine: ToolEngine<T>;
  /** Builds an element for the intent with a session-chosen id and order; returns the id. */
  create(intent: ToolIntent): string;
  /** Replaces the selection, or toggles one id in it. Ids that do not resolve are dropped. */
  select(ids: readonly string[], mode: "replace" | "toggle"): void;
  /**
   * Opens the host's text editor on an element. Returns false when there is no editor, the element
   * is gone, or it is not editable, so a tool can fall back to doing nothing.
   */
  edit(id: string): boolean;
}

/** The members every tool has, whether or not it paints an overlay. */
export interface CanvasToolCore<T extends CanvasElement = CanvasElement> {
  readonly id: string;
  readonly label: string;
  /** CSS cursor value shown while this tool is active. */
  readonly cursor: string;
  onPointerDown?(ctx: ToolContext<T>, event: CanvasPointerEvent): void;
  onPointerMove?(ctx: ToolContext<T>, event: CanvasPointerEvent): void;
  onPointerUp?(ctx: ToolContext<T>, event: CanvasPointerEvent): void;
  /** Returns true when the tool consumed the key. Runs before tool shortcuts. */
  onKeyDown?(ctx: ToolContext<T>, event: CanvasKeyEvent): boolean;
  activate?(ctx: ToolContext<T>): void;
  /** Called when another tool takes over. Must drop any uncommitted gesture state. */
  deactivate?(ctx: ToolContext<T>): void;
  /** Aborts an uncommitted gesture. Returns whether one was in progress. Escape and pointer cancel call it. */
  cancel?(ctx: ToolContext<T>): boolean;
}

/**
 * A tool. The overlay members come as a pair enforced by the type: a tool that implements
 * drawOverlay must also implement overlayBounds, and a tool with no overlay implements neither.
 *
 * overlayBounds returns this frame's painted area in world units. A zero-size rect means 'nothing
 * this frame' and is never unioned into anything. Returning undefined means 'the whole window'.
 * The composer adds the previous frame's area itself.
 */
export type CanvasTool<T extends CanvasElement = CanvasElement> = CanvasToolCore<T> &
  (
    | { drawOverlay?: undefined; overlayBounds?: undefined }
    | {
        /** Paints in world units, after the host overlay and the selection outline. */
        drawOverlay(ctx: CanvasRenderingContext2D, camera: Camera, view: ToolView<T>): void;
        overlayBounds(view: ToolView<T>): Rect | undefined;
      }
  );

/** Builds a fresh tool. The registry calls it once per registration. */
export type ToolFactory<T extends CanvasElement = CanvasElement> = () => CanvasTool<T>;
