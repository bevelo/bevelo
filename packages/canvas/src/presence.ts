// Presence: other people's cursors, selections and gestures in progress, painted over the board.
//
// Everything here is data in and pixels out. A host receives its peers from whatever presence channel
// it runs and hands them over as plain values; this file never opens a connection, never schedules a
// timer and never writes to the document. Each peer may carry:
//
// - a cursor, as a world point. The arrow and the name tag are a constant size on screen, so they are
//   drawn in CSS pixels under a `1 / scale` transform, and their world reach is the pixel reach
//   divided by the camera scale.
// - a selection, as element ids. Each selected element gets an outline in the peer's colour.
// - pending fields, the same shape the session's `onPending` reports: element id to field name to
//   value. The fields are applied to the local element with the draft's own rule (`withField`, so a
//   geometry field patches one component of `bounds`), and a ghost outline is drawn at the box that
//   results. The document is never written; a peer's gesture only becomes real when their commit
//   arrives through the document.
//
// A peer that has not been heard from for `expireAfterMs` is stale and is neither painted nor
// claimed. Time comes from `now`, so a test or a host with its own clock decides what "stale" means.
//
// The layer reports what it paints (`area`) so the engine can repaint only that, and `dirtyArea`
// unions in what it claimed last frame: after the peers change, a host invalidates `dirtyArea()` so
// the next paint erases the old cursor and draws the new one.
//
// @experimental — may change in any minor release.

import type { Point, Rect } from "./surface";
import { unionPainted } from "./compose";
import type { DraftFields } from "./draft";
import { withField } from "./fields";
import { NO_AREA, outset, sameRect } from "./geometry";
import type { Camera, CanvasDocument, CanvasElement, CanvasRenderer } from "./types";

/**
 * A gesture in progress, by element id: the fields it has written so far.
 *
 * A `Map` is what `onPending` hands out; a plain record is what survives a JSON round trip on a
 * presence channel. Both are accepted, and both are read in insertion order.
 */
export type PresencePending =
  | ReadonlyMap<string, DraftFields>
  | Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/** O(1) affine drag/scale delta broadcast for multi-element presence previews. */
export interface PresenceTransform {
  readonly dx: number;
  readonly dy: number;
  readonly scaleX?: number | undefined;
  readonly scaleY?: number | undefined;
  readonly origin?: Point | undefined;
}

/** One remote collaborator, as the host last heard of them. */
export interface PresencePeer {
  /** Stable per peer; two entries with one id are drawn once, the most recently seen. */
  readonly id: string;
  /** The words on the cursor's tag. */
  readonly name: string;
  /** Any CSS colour. The cursor, the tag, the outlines and the ghosts are painted in it. */
  readonly colour: string;
  /** The pointer, in world units. Absent when their pointer is off the canvas. */
  readonly cursor?: Point;
  /** The ids they have selected. Ids that do not resolve here are skipped. */
  readonly selection?: readonly string[];
  /** Their gesture in progress, as `onPending` reports it. */
  readonly pending?: PresencePending;
  /** Uniform drag/scale preview over `selection`, alternative to per-element `pending`. */
  readonly transform?: PresenceTransform | undefined;
  /** Active page/sub-surface identifier for peer filtering. */
  readonly pageId?: string | undefined;
  /** Collaborator's current camera viewport for follow mode. */
  readonly camera?: Camera | undefined;
  /** Whether this collaborator is actively presenting. */
  readonly presenter?: boolean | undefined;
  /** When the host last heard from them, on the clock `now` reads. */
  readonly seen: number;
  /** Whether the peer is a human user or an autonomous agent. */
  readonly actorType?: "human" | "agent" | undefined;
  /** Optional status summary for agent/collaborator activity indicators. */
  readonly status?: string | undefined;
}

/** What {@link createPresenceLayer} takes. Every member is read when the layer paints or claims, never stored. */
export interface PresenceOptions<T extends CanvasElement> {
  /** The peers as they stand. */
  readonly peers: () => readonly PresencePeer[];
  /** Optional predicate to filter live peers (for example by active `pageId`). */
  readonly filter?: ((peer: PresencePeer) => boolean) | undefined;
  /** Collapse transform ghosts to a single union outline above this count. Defaults to 256. */
  readonly maxGhostBoxes?: number | undefined;
  /** The document a peer's selection and pending fields are read against: `session.document` for a session host. */
  readonly document: () => CanvasDocument<T>;
  /** The camera the engine paints with, so the claim can size screen-constant marks. */
  readonly camera: () => Camera;
  /** The clock `seen` is on. Defaults to `Date.now`. */
  readonly now?: () => number;
  /** How long a peer stays live after it was last seen. Defaults to {@link PRESENCE_EXPIRE_MS}. */
  readonly expireAfterMs?: number;
  /**
   * The width of a name in CSS pixels at {@link PRESENCE_FONT}. The tag is sized from it, and the
   * text is squeezed into the tag if the guess was short, so nothing paints outside the claim.
   * Defaults to a per-character estimate.
   */
  readonly measureText?: (text: string) => number;
}

/** A presence layer: what to paint, and where it paints. */
export interface PresenceLayer {
  /** Paints every live peer, in world units, under the camera transform the engine applied. */
  draw(ctx: CanvasRenderingContext2D, camera: Camera): void;
  /** The world rect the live peers cover now. Zero-size when there is nothing to paint. */
  area(): Rect;
  /**
   * The area for this frame's paint, recorded as what is on screen once it is painted. The renderer
   * from {@link withPresence} calls it from `overlayBounds`; a host painting the layer itself calls
   * it once per frame before `draw`.
   */
  claim(): Rect;
  /** What was last claimed together with what is covered now: the rect a host invalidates after the peers change. */
  dirtyArea(): Rect;
  /** The peers that are live now, one per id. */
  live(): readonly PresencePeer[];
  /** When the next live peer goes stale, on the `now` clock, or `undefined` when none is live. */
  nextExpiry(): number | undefined;
}

/** A peer goes stale this long after it was last seen: 30 seconds. */
export const PRESENCE_EXPIRE_MS = 30_000;

/** The font a cursor's name tag is set in. */
export const PRESENCE_FONT = "600 11px system-ui, sans-serif";

/**
 * The cursor arrow, in CSS pixels with its tip at the origin. Filled in the peer's colour and edged
 * in white, with round joins so the edge never reaches past half its width.
 */
export const CURSOR_ARROW: readonly Point[] = [
  { x: 0, y: 0 },
  { x: 0, y: 16 },
  { x: 4.5, y: 12 },
  { x: 7.5, y: 18.5 },
  { x: 10, y: 17.5 },
  { x: 7, y: 11 },
  { x: 12, y: 11 },
];

/** The arrow's white edge, in CSS pixels. */
export const CURSOR_EDGE_PX = 1.5;

/** Where the name tag sits from the cursor tip, its height, its side padding and its width limits, in CSS pixels. */
export const TAG_OFFSET_PX: Point = { x: 10, y: 20 };
export const TAG_HEIGHT_PX = 18;
export const TAG_PADDING_PX = 6;
export const TAG_MIN_WIDTH_PX = 24;
export const TAG_MAX_WIDTH_PX = 160;
const TAG_RADIUS_PX = 4;

/** A selected element's outline: outset this far from its box, stroked this wide, in CSS pixels. */
export const PEER_OUTLINE_OUTSET_PX = 3;
export const PEER_OUTLINE_WIDTH_PX = 2;

/** A ghost's dashed outline sits on the previewed box, stroked this wide, in CSS pixels. */
export const GHOST_WIDTH_PX = 2;

/** The ghost's fill opacity over the previewed box. */
const GHOST_FILL_ALPHA = 0.12;

/** The estimate a name is measured with when the host gives no measure: wide enough for most of the 11 px faces. */
function estimateWidth(text: string): number {
  return text.length * 7;
}

/** The pending fields as `[id, [field, value][]]` pairs, from either shape a host may hold. */
export function pendingEntries(pending: PresencePending): Array<readonly [string, ReadonlyArray<readonly [string, unknown]>]> {
  const out: Array<readonly [string, ReadonlyArray<readonly [string, unknown]>]> = [];
  if (pending instanceof Map) {
    for (const [id, fields] of pending as ReadonlyMap<string, DraftFields>) out.push([id, [...fields.entries()]]);
    return out;
  }
  for (const [id, fields] of Object.entries(pending as Readonly<Record<string, Readonly<Record<string, unknown>>>>)) {
    out.push([id, Object.entries(fields)]);
  }
  return out;
}

/** The pending fields as a plain record, ready to put on a presence channel as JSON. */
export function pendingToRecord(pending: ReadonlyMap<string, DraftFields>): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [id, fields] of pending) out[id] = Object.fromEntries(fields);
  return out;
}

/** Applies a presence affine transform to a world box. */
export function applyPresenceTransform(box: Rect, transform: PresenceTransform): Rect {
  const sx = transform.scaleX !== undefined && Number.isFinite(transform.scaleX) ? transform.scaleX : 1;
  const sy = transform.scaleY !== undefined && Number.isFinite(transform.scaleY) ? transform.scaleY : 1;
  const ox = transform.origin !== undefined && Number.isFinite(transform.origin.x) ? transform.origin.x : 0;
  const oy = transform.origin !== undefined && Number.isFinite(transform.origin.y) ? transform.origin.y : 0;
  const dx = Number.isFinite(transform.dx) ? transform.dx : 0;
  const dy = Number.isFinite(transform.dy) ? transform.dy : 0;
  const x0 = ox + (box.x - ox) * sx + dx;
  const x1 = ox + (box.x + box.width - ox) * sx + dx;
  const y0 = oy + (box.y - oy) * sy + dy;
  const y1 = oy + (box.y + box.height - oy) * sy + dy;
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
}

/** Reduces uniform translate-only `pending` fields into a single transform, or `undefined` when non-uniform. */
export function pendingToTransform<T extends CanvasElement>(
  document: CanvasDocument<T>,
  pending: PresencePending,
  tolerance = 1e-3,
): PresenceTransform | undefined {
  const entries = pendingEntries(pending);
  if (entries.length === 0) return undefined;
  let refDx: number | undefined;
  let refDy: number | undefined;
  for (const [id, fields] of entries) {
    const element = document.get(id);
    if (element === undefined) return undefined;
    let nextX = element.bounds.x;
    let nextY = element.bounds.y;
    for (const [field, value] of fields) {
      if ((field !== "x" && field !== "y") || typeof value !== "number" || !Number.isFinite(value)) return undefined;
      if (field === "x") nextX = value;
      else nextY = value;
    }
    const dx = nextX - element.bounds.x;
    const dy = nextY - element.bounds.y;
    if (refDx === undefined) {
      refDx = dx;
      refDy = dy;
    } else if (Math.abs(dx - refDx) > tolerance || Math.abs(dy - refDy!) > tolerance) {
      return undefined;
    }
  }
  if (refDx === undefined || refDy === undefined) return undefined;
  if (Math.abs(refDx) <= tolerance && Math.abs(refDy) <= tolerance) return undefined;
  return { dx: refDx, dy: refDy };
}

/** The element with a peer's pending fields applied, by the same rule the draft applies its own. */
export function previewElement<T extends CanvasElement>(element: T, fields: Iterable<readonly [string, unknown]>): T {
  let next = element;
  for (const [field, value] of fields) next = withField(next, field, value);
  return next;
}

/** The peers that are live at `now`, one per id: the most recently seen entry wins. */
export function livePeers(peers: readonly PresencePeer[], now: number, expireAfterMs: number = PRESENCE_EXPIRE_MS): PresencePeer[] {
  const byId = new Map<string, PresencePeer>();
  for (const peer of peers) {
    if (!(now - peer.seen <= expireAfterMs)) continue;
    const known = byId.get(peer.id);
    if (known === undefined || peer.seen >= known.seen) byId.set(peer.id, peer);
  }
  return [...byId.values()];
}

const tagWidthCache = /* @__PURE__ */ new WeakMap<(text: string) => number, Map<string, number>>();

/** The tag's width in CSS pixels for a name, inside the tag's limits. */
function tagWidth(name: string, measure: (text: string) => number): number {
  let cache = tagWidthCache.get(measure);
  if (cache === undefined) {
    cache = new Map();
    tagWidthCache.set(measure, cache);
  }
  const hit = cache.get(name);
  if (hit !== undefined) return hit;
  const measured = measure(name);
  const text = Number.isFinite(measured) && measured > 0 ? measured : 0;
  const width = Math.min(TAG_MAX_WIDTH_PX, Math.max(TAG_MIN_WIDTH_PX, Math.ceil(text) + TAG_PADDING_PX * 2));
  if (cache.size >= 512) cache.clear();
  cache.set(name, width);
  return width;
}

/** The arrow's painted extent in CSS pixels from the tip, its white edge included. */
const ARROW_EXTENT: Rect = (() => {
  const xs = CURSOR_ARROW.map((point) => point.x);
  const ys = CURSOR_ARROW.map((point) => point.y);
  return outset(
    { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) },
    CURSOR_EDGE_PX / 2,
  );
})();

/** A peer's marks, resolved against the document once: the boxes to outline and the ghosts to draw. */
interface PeerMarks {
  readonly peer: PresencePeer;
  readonly outlined: readonly Rect[];
  readonly ghosts: readonly Rect[];
  readonly tag: number;
}

/**
 * Creates a presence layer. Wrap a renderer with it through {@link withPresence}, or paint it from a
 * host's own `drawOverlay` and union {@link PresenceLayer.claim} into the host's `overlayBounds`.
 */
export function createPresenceLayer<T extends CanvasElement>(options: PresenceOptions<T>): PresenceLayer {
  const now = options.now ?? Date.now;
  const ttl = options.expireAfterMs ?? PRESENCE_EXPIRE_MS;
  const measure = options.measureText ?? estimateWidth;
  const maxGhosts = Math.max(1, Math.floor(options.maxGhostBoxes ?? 256));
  let claimed: Rect = NO_AREA;

  const live = (): PresencePeer[] => {
    const peers = livePeers(options.peers(), now(), ttl);
    return options.filter === undefined ? peers : peers.filter(options.filter);
  };

  const marksOf = (peer: PresencePeer, document: CanvasDocument<T>): PeerMarks => {
    let outlined: Rect[] = [];
    for (const id of peer.selection ?? []) {
      const element = document.get(id);
      if (element !== undefined) outlined.push(element.bounds);
    }
    const union = outlined.length > maxGhosts ? unionPainted(outlined) : undefined;
    if (union !== undefined) {
      outlined = union.width > 0 && union.height > 0 ? [union] : [];
    }
    const ghosts: Rect[] = [];
    if (peer.transform !== undefined && outlined.length > 0) {
      if (union !== undefined) {
        const preview = applyPresenceTransform(union, peer.transform);
        if (preview.width > 0 && preview.height > 0 && !sameRect(preview, union)) ghosts.push(preview);
      } else {
        for (const box of outlined) {
          const preview = applyPresenceTransform(box, peer.transform);
          if (preview.width > 0 && preview.height > 0 && !sameRect(preview, box)) ghosts.push(preview);
        }
      }
    }
    if (peer.pending !== undefined) {
      for (const [id, fields] of pendingEntries(peer.pending)) {
        const element = document.get(id);
        if (element === undefined) continue;
        const preview = previewElement(element, fields).bounds;
        // A preview that lands where the element already is shows nothing a ghost could add.
        if (!(preview.width > 0 && preview.height > 0) || sameRect(preview, element.bounds)) {
          continue;
        }
        ghosts.push(preview);
      }
    }
    return { peer, outlined, ghosts, tag: tagWidth(peer.name, measure) };
  };

  const marks = (): PeerMarks[] => {
    const document = options.document();
    return live().map((peer) => marksOf(peer, document));
  };

  /** The world rect one peer's marks paint into at a scale. */
  const reachOf = (mark: PeerMarks, scale: number): Rect[] => {
    const rects: Rect[] = [];
    const outlineReach = (PEER_OUTLINE_OUTSET_PX + PEER_OUTLINE_WIDTH_PX / 2) / scale;
    for (const box of mark.outlined) rects.push(outset(box, outlineReach));
    const ghostReach = GHOST_WIDTH_PX / 2 / scale;
    for (const box of mark.ghosts) rects.push(outset(box, ghostReach));
    const cursor = mark.peer.cursor;
    if (cursor !== undefined && Number.isFinite(cursor.x) && Number.isFinite(cursor.y)) {
      const left = ARROW_EXTENT.x;
      const top = ARROW_EXTENT.y;
      const right = Math.max(ARROW_EXTENT.x + ARROW_EXTENT.width, TAG_OFFSET_PX.x + mark.tag);
      const bottom = Math.max(ARROW_EXTENT.y + ARROW_EXTENT.height, TAG_OFFSET_PX.y + TAG_HEIGHT_PX);
      rects.push({
        x: cursor.x + left / scale,
        y: cursor.y + top / scale,
        width: (right - left) / scale,
        height: (bottom - top) / scale,
      });
    }
    return rects;
  };

  const area = (): Rect => {
    const scale = options.camera().scale;
    if (!(scale > 0) || !Number.isFinite(scale)) return NO_AREA;
    return unionPainted(marks().flatMap((mark) => reachOf(mark, scale)));
  };

  const draw = (ctx: CanvasRenderingContext2D, camera: Camera): void => {
    const scale = camera.scale;
    if (!(scale > 0) || !Number.isFinite(scale)) return;
    // Outlines and ghosts first, every cursor after: a cursor is never hidden under someone's box.
    const all = marks();
    for (const mark of all) {
      ctx.save();
      try {
        drawBoxes(ctx, mark, scale);
      } finally {
        ctx.restore();
      }
    }
    for (const mark of all) {
      const cursor = mark.peer.cursor;
      if (cursor === undefined || !Number.isFinite(cursor.x) || !Number.isFinite(cursor.y)) continue;
      ctx.save();
      try {
        drawCursor(ctx, cursor, scale, mark.peer, mark.tag);
      } finally {
        ctx.restore();
      }
    }
  };

  return {
    draw,
    area,
    claim(): Rect {
      claimed = area();
      return claimed;
    },
    dirtyArea: () => unionPainted([claimed, area()]),
    live,
    nextExpiry(): number | undefined {
      let next: number | undefined;
      for (const peer of live()) {
        const at = peer.seen + ttl;
        if (next === undefined || at < next) next = at;
      }
      return next;
    },
  };
}

/**
 * The host's renderer with a presence layer painted above its own overlay.
 *
 * The claim is the host's claim and the layer's together. A host with an overlay but no
 * `overlayBounds` claims the whole window, and so does the result.
 */
export function withPresence<T extends CanvasElement>(host: CanvasRenderer<T>, layer: PresenceLayer): CanvasRenderer<T> {
  return {
    draw(ctx, element, camera) {
      host.draw(ctx, element, camera);
    },
    drawOverlay(ctx, camera) {
      if (host.drawOverlay !== undefined) {
        ctx.save();
        try {
          host.drawOverlay(ctx, camera);
        } finally {
          ctx.restore();
        }
      }
      layer.draw(ctx, camera);
    },
    overlayBounds() {
      const own = layer.claim();
      if (host.drawOverlay === undefined) return own;
      const hosted = host.overlayBounds?.();
      return hosted === undefined ? undefined : unionPainted([hosted, own]);
    },
  };
}

/** A peer's selection outlines and gesture ghosts, in world units with screen-constant strokes. */
function drawBoxes(ctx: CanvasRenderingContext2D, mark: PeerMarks, scale: number): void {
  const colour = mark.peer.colour;
  if (mark.outlined.length > 0) {
    const out = PEER_OUTLINE_OUTSET_PX / scale;
    ctx.setLineDash([]);
    ctx.strokeStyle = colour;
    ctx.lineWidth = PEER_OUTLINE_WIDTH_PX / scale;
    for (const box of mark.outlined) ctx.strokeRect(box.x - out, box.y - out, box.width + out * 2, box.height + out * 2);
  }
  if (mark.ghosts.length > 0) {
    ctx.fillStyle = colour;
    ctx.strokeStyle = colour;
    ctx.lineWidth = GHOST_WIDTH_PX / scale;
    ctx.setLineDash([6 / scale, 4 / scale]);
    for (const box of mark.ghosts) {
      ctx.globalAlpha = GHOST_FILL_ALPHA;
      ctx.fillRect(box.x, box.y, box.width, box.height);
      ctx.globalAlpha = 1;
      ctx.strokeRect(box.x, box.y, box.width, box.height);
    }
  }
}

/** The arrow and the name tag, drawn in CSS pixels from the cursor's tip. */
function drawCursor(ctx: CanvasRenderingContext2D, at: Point, scale: number, peer: PresencePeer, tag: number): void {
  ctx.translate(at.x, at.y);
  ctx.scale(1 / scale, 1 / scale);
  ctx.setLineDash([]);
  ctx.lineJoin = "round";

  ctx.beginPath();
  const [first, ...rest] = CURSOR_ARROW;
  if (first !== undefined) ctx.moveTo(first.x, first.y);
  for (const point of rest) ctx.lineTo(point.x, point.y);
  ctx.closePath();
  ctx.fillStyle = peer.colour;
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = CURSOR_EDGE_PX;
  ctx.stroke();

  const x = TAG_OFFSET_PX.x;
  const y = TAG_OFFSET_PX.y;
  const r = TAG_RADIUS_PX;
  const w = tag;
  const h = TAG_HEIGHT_PX;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = PRESENCE_FONT;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  // The last argument squeezes a name wider than the measure guessed into the tag, so the text never
  // paints outside the area the layer claimed.
  ctx.fillText(peer.name, x + TAG_PADDING_PX, y + h / 2, w - TAG_PADDING_PX * 2);
}
