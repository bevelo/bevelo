// The select tool: pick elements, drag them, resize the selection by its handles (handles.ts), or
// sweep a marquee to select many.
//
// Pressing on an element outside the selection replaces it with that element; pressing on one
// already in it keeps the group (shift toggles membership instead). Either way the press drags the
// whole selection. Pressing on empty space clears the selection and sweeps a marquee. Dragging
// writes each selected element's `x` and `y` on every pointer move, and a resize writes only the
// components its handle moves, so a concurrent edit of another component is never overwritten
// (fields.ts). The session's gesture draft turns those moves into one write per changed field on
// release, and a cancel into none (draft.ts).
//
// A lone selection also gets corner handles, and they claim a press before anything beneath
// them: within HANDLE_HIT_PX / scale of a bounds corner the press starts a resize — even a
// shift-press, because a handle has no toggle semantics. The gesture is the drag's state
// machine with one write per move; each moving edge keeps its direction (`newEdge = fixed ±
// max(min, directed pointer − fixed)`), so a drag across the fixed anchor freezes that edge at
// the screen-constant minimum instead of flipping the box. Whether ink should mirror when
// flipped is a product decision that has not been made; clamping makes the gesture predictable
// at every position instead.
//
// A marquee is answered by `list`, which may return more than intersects (types.ts). The tool
// filters that answer with `intersectRects` before it selects anything; without the filter a
// superset adapter would select elements the marquee never touched.
//
// @experimental — may change in any minor release.

import { intersectRects } from "../surface";
import type { Point, Rect } from "../surface";
import { HANDLE_HIT_PX, MIN_SIZE_PX, SELECTION_COLOUR } from "../compose";
import { handleTarget, handleUnder } from "../handles";
import { moveCentreInto, resizeBox, resizeTurned, scaleInto } from "../resize";
import type { ResizeHandle, ResizeOptions, TurnedFrame } from "../resize";
import { NO_AREA, WHOLE, boxBetween, outset, unionBoxes } from "../geometry";
import type { GeometryField } from "../fields";
import { orderBetween } from "../order";
import { normalizeAngle, rotateHandlePoint } from "../rotation";
import { edgeGuide, snapEdge, snapOffset } from "../snap";
import type { SnapGuide } from "../snap";
import type { CanvasKeyEvent, CanvasTool, CanvasPointerEvent, ToolContext, ToolView } from "../tool";
import type { CanvasElement } from "../types";

/** The default marquee is 2 / scale wide, so its outline reaches 1 / scale outside its box. */
const MARQUEE_HALF_WIDTH = 1;

/**
 * A resize in progress. The new geometry is computed from the pointer's current position against
 * the state the press found, so the press position itself is not kept.
 *
 * - `box`: one unturned element. `written` collects the components the gesture has changed, so a
 *   concurrent edit of another component survives and a cancel restores exactly what was written.
 * - `turned`: one turned element resized on its own axes through the host's rotation policy.
 * - `selection`: several elements (or a group's members) scaled with their union box. A turned
 *   member cannot scale on the selection's axes, so it keeps its size and its centre follows.
 */
type ResizeGesture<T extends CanvasElement> =
  | {
      readonly kind: "box";
      readonly id: string;
      readonly handle: ResizeHandle;
      readonly origin: Rect;
      readonly written: Set<GeometryField>;
      /** What the moving edges can snap to, taken at the press. */
      readonly targets: readonly Rect[];
    }
  | {
      readonly kind: "turned";
      readonly id: string;
      readonly handle: ResizeHandle;
      readonly element: T;
      readonly frame: TurnedFrame;
      readonly angle: number;
    }
  | {
      readonly kind: "selection";
      readonly handle: ResizeHandle;
      readonly box: Rect;
      readonly members: ReadonlyMap<string, { readonly bounds: Rect; readonly scalable: boolean }>;
    };

/** The components a box resize changes, for a handle and the modifiers held. */
function resizeFields(handle: ResizeHandle, options: ResizeOptions): GeometryField[] {
  const movesX = handle.includes("e") || handle.includes("w");
  const movesY = handle.includes("n") || handle.includes("s");
  const aspect = options.keepAspect === true;
  const centre = options.fromCentre === true;
  const fields: GeometryField[] = [];
  if (handle.includes("w") || centre || (aspect && !movesX)) fields.push("x");
  if (handle.includes("n") || centre || (aspect && !movesY)) fields.push("y");
  if (movesX || aspect) fields.push("width");
  if (movesY || aspect) fields.push("height");
  return fields;
}

/** Every geometry component: a rotation rewrites the whole turned box. */
const ALL_FIELDS: readonly GeometryField[] = ["x", "y", "width", "height"];

/** The components a drag moves. */
const DRAG_FIELDS: readonly GeometryField[] = ["x", "y"];

/** Writes the given components of `box` to one element, one field per write. */
function writeFields<T extends CanvasElement>(ctx: ToolContext<T>, id: string, box: Rect, fields: readonly GeometryField[]): void {
  for (const field of fields) ctx.document.set(id, field, box[field]);
}

/** The colour alignment guides are drawn in. */
const GUIDE_COLOUR = "#ff4fa3";

/**
 * After a drag, each moved element that is not inside a group joins the topmost frame under its
 * centre, or leaves the frame it was in. A joining element is raised above the frame if it was
 * below it, so the frame's fill never hides it.
 */
function settleFrames<T extends CanvasElement>(ctx: ToolContext<T>, ids: readonly string[]): void {
  const field = ctx.structure.parentField;
  if (field === undefined) return;
  for (const id of ids) {
    const current = ctx.structure.parentOf(id);
    if (current !== undefined && ctx.structure.containerOf(current) === "group") continue;
    const element = ctx.document.get(id);
    if (element === undefined) continue;
    const centre = { x: element.bounds.x + element.bounds.width / 2, y: element.bounds.y + element.bounds.height / 2 };
    const own = new Set([id, ...ctx.structure.descendantsOf(id)]);
    const inside = (box: Rect): boolean =>
      centre.x >= box.x && centre.x < box.x + box.width && centre.y >= box.y && centre.y < box.y + box.height;
    const frames = ctx.document
      .list({ x: centre.x - 0.5, y: centre.y - 0.5, width: 1, height: 1 })
      .filter((candidate) => !own.has(candidate.id) && ctx.structure.containerOf(candidate.id) === "frame")
      .filter((candidate) => inside(candidate.bounds));
    const frame = frames[frames.length - 1];
    const next = frame?.id;
    if (next === current) continue;
    ctx.document.set(id, field, next);
    if (frame !== undefined && element.order < frame.order) {
      const stack = ctx.document.list(WHOLE);
      const above = stack[stack.findIndex((candidate) => candidate.id === frame.id) + 1];
      ctx.document.set(id, "order", orderBetween(frame.order, above?.id === id ? undefined : above?.order));
    }
  }
}

/** Two presses this close in time and space are a double press. */
const DOUBLE_PRESS_MS = 400;
const DOUBLE_PRESS_PX = 4;

/** The child of `scope` on the path from `id` up, or `undefined` when `id` is not inside `scope`. */
function childOf<T extends CanvasElement>(ctx: ToolContext<T>, scope: string, id: string): string | undefined {
  let cursor: string | undefined = id;
  while (cursor !== undefined) {
    const parent = ctx.structure.parentOf(cursor);
    if (parent === scope) return cursor;
    cursor = parent;
  }
  return undefined;
}

/** What a plain press on `pressed` selects, given the selection and whether it is a double press. */
function pressRoot<T extends CanvasElement>(ctx: ToolContext<T>, pressed: string, double: boolean): string {
  const selected = ctx.selection.ids();
  // Entering: a double press inside a selected group selects its child under the pointer.
  if (double) {
    for (const id of selected) {
      if (ctx.structure.containerOf(id) !== "group") continue;
      const child = childOf(ctx, id, pressed);
      if (child !== undefined) return child;
    }
  }
  // Inside: a member of a group is selected, and the press lands in the same group.
  for (const id of selected) {
    const scope = ctx.structure.parentOf(id);
    if (scope === undefined || ctx.structure.containerOf(scope) !== "group") continue;
    const child = childOf(ctx, scope, pressed);
    if (child !== undefined) return child;
  }
  return ctx.structure.selectionRoot(pressed);
}

/** Creates a select tool. Each session gets its own, so two sessions never share a gesture. */
export function selectTool<T extends CanvasElement>(): CanvasTool<T> {
  // The world point the drag started at, and each dragged element's bounds at that point.
  let drag:
    | {
        readonly start: Point;
        readonly origins: ReadonlyMap<string, Rect>;
        /** Point fields that move with the drag, each with its value at the press. */
        readonly points: ReadonlyMap<string, ReadonlyMap<string, Point>>;
        readonly roots: readonly string[];
        /** The union of the moving boxes at the press, and what they can snap to. */
        readonly box: Rect | undefined;
        readonly targets: readonly Rect[];
      }
    | undefined;
  // The alignment guides of the last drag move, in world units.
  let guides: readonly SnapGuide[] = [];
  let marquee: { readonly start: Point; end: Point } | undefined;
  // The last press, for recognising a double press.
  let lastPress: { readonly time: number; readonly screen: Point } | undefined;
  // Where the marquee painted last frame — the claim has to include it or a shrinking sweep
  // leaves its old outline outside the new claim (the same trail the shape tool had).
  let resize: ResizeGesture<T> | undefined;
  // A rotation: the element as the press found it, the centre it turns about, and the pointer's
  // starting angle about that centre.
  let turn:
    | { readonly id: string; readonly origin: T; readonly centre: Point; readonly pointerStart: number; readonly angleStart: number }
    | undefined;

  return {
    id: "select",
    label: "Select",
    cursor: "default",

    onPointerDown(ctx, event: CanvasPointerEvent): void {
      if (event.button !== 0) return;
      // ① A lone selection's corner handles take the press first, before the element beneath
      // them and before shift's toggle: a handle is not an element, and pressing one means
      // "resize this", whatever else sits under the pointer.
      const ids = ctx.selection.ids();
      if (ids.length === 1) {
        const first = ids[0];
        const selected = first === undefined ? undefined : ctx.document.get(first);
        // A locked element has no handles, so a press on its corner is a press on the element beneath.
        // The rotate handle sits above the box and takes the press before anything else.
        if (selected !== undefined && !ctx.traits(selected).locked && ctx.rotation?.canRotate(selected) === true) {
          const handle = rotateHandlePoint(selected.bounds, ctx.camera.scale);
          if (Math.hypot(event.world.x - handle.x, event.world.y - handle.y) <= HANDLE_HIT_PX / ctx.camera.scale) {
            const centre = { x: selected.bounds.x + selected.bounds.width / 2, y: selected.bounds.y + selected.bounds.height / 2 };
            turn = {
              id: selected.id,
              origin: selected,
              centre,
              pointerStart: Math.atan2(event.world.y - centre.y, event.world.x - centre.x),
              angleStart: ctx.rotation.angleOf(selected),
            };
            return;
          }
        }
      }
      // The resize handles of the selection (handles.ts), whatever it is: one box, one turned
      // element, or a selection that scales as a whole.
      const target = handleTarget(ctx);
      const handle = target === undefined ? undefined : handleUnder(target, event.world, HANDLE_HIT_PX / ctx.camera.scale, ctx.camera.scale);
      if (target !== undefined && handle !== undefined) {
        if (target.kind === "box") {
          resize = {
            kind: "box",
            id: target.element.id,
            handle,
            origin: target.box,
            written: new Set(),
            targets: ctx.snap === undefined ? [] : ctx.snap.targets(new Set([target.element.id])),
          };
        } else if (target.kind === "turned") {
          resize = { kind: "turned", id: target.element.id, handle, element: target.element, frame: target.frame, angle: target.angle };
        } else {
          const members = new Map<string, { bounds: Rect; scalable: boolean }>();
          for (const root of target.roots) {
            for (const id of [root.id, ...ctx.structure.descendantsOf(root.id)]) {
              const element = id === root.id ? root : ctx.document.get(id);
              if (element === undefined || ctx.traits(element).locked) continue;
              // A group's box is its members'; it is never written itself.
              if (ctx.traits(element).container === "group") continue;
              members.set(id, { bounds: element.bounds, scalable: (ctx.rotation?.angleOf(element) ?? 0) === 0 });
            }
          }
          resize = { kind: "selection", handle, box: target.box, members };
        }
        return;
      }
      // ② The element beneath the press: select, then drag the whole selection.
      const pressed = ctx.engine.hitAt(event.screen);
      const double =
        pressed !== undefined &&
        lastPress !== undefined &&
        event.time !== undefined &&
        event.time - lastPress.time <= DOUBLE_PRESS_MS &&
        Math.hypot(event.screen.x - lastPress.screen.x, event.screen.y - lastPress.screen.y) <= DOUBLE_PRESS_PX;
      lastPress = event.time === undefined ? undefined : { time: event.time, screen: event.screen };
      // A press on a group member selects the outermost group, except: Ctrl/Cmd reaches the member;
      // a double press on a selected group enters it; and inside a group (a member is selected),
      // a press on another member of that group selects that member's branch directly.
      const hit = pressed === undefined || event.ctrlKey || event.metaKey ? pressed : pressRoot(ctx, pressed, double);
      if (hit !== undefined) {
        // Shift toggles the element in the selection. Without shift, a press on an element that is
        // already selected keeps the group, so a marquee-selected group drags together; a press on
        // an element outside the selection replaces it.
        if (event.shiftKey) ctx.select([hit], "toggle");
        else if (!ctx.selection.has(hit)) ctx.select([hit], "replace");
        // A shift-press that removed the element leaves nothing to drag.
        if (!ctx.selection.has(hit)) return;
        // A locked element is selected but does not move: it stays out of the drag's origins.
        // A container moves with its members. Locked members stay where they are.
        const origins = new Map<string, Rect>();
        const points = new Map<string, Map<string, Point>>();
        const roots: string[] = [];
        for (const id of ctx.selection.ids()) {
          const element = ctx.document.get(id);
          if (element === undefined || ctx.traits(element).locked) continue;
          roots.push(id);
          const traits = ctx.traits(element);
          for (const field of traits.points ?? []) {
            const value = (element as unknown as Record<string, unknown>)[field] as Point | undefined;
            if (value === undefined || !Number.isFinite(value.x) || !Number.isFinite(value.y)) continue;
            if (!points.has(id)) points.set(id, new Map());
            points.get(id)!.set(field, { x: value.x, y: value.y });
          }
          const carried = traits.carries;
          for (const member of carried ?? [id, ...ctx.structure.descendantsOf(id)]) {
            const moving = member === id ? element : ctx.document.get(member);
            if (moving !== undefined && !ctx.traits(moving).locked) origins.set(member, moving.bounds);
          }
        }
        if (origins.size === 0 && points.size === 0) return;
        drag = {
          start: event.world,
          origins,
          points,
          roots,
          box: unionBoxes(origins.values()),
          targets: ctx.snap === undefined ? [] : ctx.snap.targets(new Set(origins.keys())),
        };
        return;
      }
      // ③ Empty space: clear the selection and sweep a marquee.
      ctx.select([], "replace");
      marquee = { start: event.world, end: event.world };
    },

    onPointerMove(ctx, event: CanvasPointerEvent): void {
      if (turn !== undefined) {
        const rotation = ctx.rotation;
        if (rotation === undefined || ctx.document.get(turn.id) === undefined) {
          turn = undefined;
          return;
        }
        const pointer = Math.atan2(event.world.y - turn.centre.y, event.world.x - turn.centre.x);
        const angle = normalizeAngle(turn.angleStart + pointer - turn.pointerStart, event.shiftKey);
        ctx.document.set(turn.id, rotation.field, angle);
        for (const [field, value] of Object.entries(rotation.fieldsAt(turn.origin, angle))) ctx.document.set(turn.id, field, value);
        writeFields(ctx, turn.id, rotation.boundsAt(turn.origin, angle), ALL_FIELDS);
        return;
      }
      if (resize !== undefined) {
        // One write per move, like a drag. An element deleted mid-gesture is dropped silently:
        // there is nothing left worth writing, and no origin to restore to a document that no
        // longer holds it.
        const options: ResizeOptions = { min: MIN_SIZE_PX / ctx.camera.scale, keepAspect: event.shiftKey, fromCentre: event.altKey };
        if (resize.kind === "selection") {
          const next = resizeBox(resize.box, resize.handle, event.world, options);
          for (const [id, member] of resize.members) {
            if (ctx.document.get(id) === undefined) continue;
            const box = member.scalable ? scaleInto(member.bounds, resize.box, next) : moveCentreInto(member.bounds, resize.box, next);
            writeFields(ctx, id, box, ALL_FIELDS);
          }
          return;
        }
        if (ctx.document.get(resize.id) === undefined) {
          resize = undefined;
          return;
        }
        if (resize.kind === "turned") {
          const rotation = ctx.rotation;
          if (rotation === undefined) return;
          const frame = resizeTurned(resize.frame, resize.angle, resize.handle, event.world, options);
          const result = rotation.resizeTo(resize.element, frame);
          for (const [field, value] of Object.entries(result.fields)) ctx.document.set(resize.id, field, value);
          writeFields(ctx, resize.id, result.bounds, ALL_FIELDS);
          return;
        }
        for (const field of resizeFields(resize.handle, options)) resize.written.add(field);
        // A plain edge resize snaps the edges it moves; with Shift or Alt the edges follow a rule
        // of their own, so snapping is off.
        let at = event.world;
        guides = [];
        const targets = resize.targets;
        if (ctx.snap !== undefined && options.keepAspect !== true && options.fromCentre !== true) {
          const threshold = ctx.snap.thresholdPx / ctx.camera.scale;
          const snapOptions = { grid: ctx.snap.grid };
          const lines: Array<["x" | "y", number]> = [];
          let x = at.x;
          let y = at.y;
          if (resize.handle.includes("e") || resize.handle.includes("w")) {
            const snapped = snapEdge(at.x, "x", resize.targets, threshold, snapOptions);
            x = snapped.value;
            if (snapped.line !== undefined) lines.push(["x", snapped.line]);
          }
          if (resize.handle.includes("n") || resize.handle.includes("s")) {
            const snapped = snapEdge(at.y, "y", resize.targets, threshold, snapOptions);
            y = snapped.value;
            if (snapped.line !== undefined) lines.push(["y", snapped.line]);
          }
          at = { x, y };
          const next = resizeBox(resize.origin, resize.handle, at, options);
          guides = lines.map(([axis, line]) => edgeGuide(axis, line, next, targets));
        }
        writeFields(ctx, resize.id, resizeBox(resize.origin, resize.handle, at, options), [...resize.written]);
        return;
      }
      if (drag !== undefined) {
        let dx = event.world.x - drag.start.x;
        let dy = event.world.y - drag.start.y;
        guides = [];
        // Alt turns snapping off for this move.
        if (ctx.snap !== undefined && drag.box !== undefined && !event.altKey) {
          const snapped = snapOffset(drag.box, dx, dy, drag.targets, ctx.snap.thresholdPx / ctx.camera.scale, {
            grid: ctx.snap.grid,
            spacing: ctx.snap.spacing,
          });
          dx = snapped.dx;
          dy = snapped.dy;
          guides = snapped.guides;
        }
        // `x` and `y` only: a concurrent resize of the same element keeps its width and height.
        for (const [id, origin] of drag.origins) {
          writeFields(ctx, id, { x: origin.x + dx, y: origin.y + dy, width: origin.width, height: origin.height }, DRAG_FIELDS);
        }
        for (const [id, fields] of drag.points) {
          for (const [field, origin] of fields) ctx.document.set(id, field, { x: origin.x + dx, y: origin.y + dy });
        }
        return;
      }
      if (marquee === undefined) return;
      marquee.end = event.world;
      if (ctx.selectionStyle?.marqueeSelectsWhileDragging !== true) return;
      const hits = marqueeHits(ctx, boxBetween(marquee.start, marquee.end), event.ctrlKey || event.metaKey);
      const current = ctx.selection.ids();
      if (hits.length !== current.length || hits.some((id) => !current.includes(id))) ctx.select(hits, "replace");
    },

    onPointerUp(ctx, event: CanvasPointerEvent): void {
      if (turn !== undefined) {
        turn = undefined;
        return;
      }
      if (resize !== undefined) {
        guides = [];
        // The release ends the gesture. The last move already wrote the final bounds, so an up
        // is never a second write.
        resize = undefined;
        return;
      }
      if (drag !== undefined) {
        const roots = drag.roots;
        drag = undefined;
        guides = [];
        settleFrames(ctx, roots);
        return;
      }
      if (marquee === undefined) return;
      marquee.end = event.world;
      const box = boxBetween(marquee.start, marquee.end);
      marquee = undefined;
      ctx.select(marqueeHits(ctx, box, event.ctrlKey || event.metaKey), "replace");
    },

    onKeyDown(ctx: ToolContext<T>, event: CanvasKeyEvent): boolean {
      // Enter opens the text editor on a lone selection that can take text, and consumes the key.
      if (event.key !== "Enter") return false;
      const ids = ctx.selection.ids();
      if (ids.length !== 1) return false;
      const only = ids[0];
      if (only === undefined) return false;
      const element = ctx.document.get(only);
      if (element === undefined || !ctx.traits(element).editable) return false;
      ctx.edit(only);
      return true;
    },

    cancel(ctx: ToolContext<T>): boolean {
      if (turn !== undefined) {
        if (ctx.rotation !== undefined) {
          ctx.document.set(turn.id, ctx.rotation.field, turn.angleStart);
          const origin = turn.origin as unknown as Record<string, unknown>;
          for (const field of Object.keys(ctx.rotation.fieldsAt(turn.origin, turn.angleStart))) {
            ctx.document.set(turn.id, field, origin[field]);
          }
          writeFields(ctx, turn.id, turn.origin.bounds, ALL_FIELDS);
        }
        turn = undefined;
        return true;
      }
      if (resize !== undefined) {
        guides = [];
        // A cancelled resize puts back what the press found.
        if (resize.kind === "box") {
          writeFields(ctx, resize.id, resize.origin, [...resize.written]);
        } else if (resize.kind === "turned") {
          const origin = resize.element as unknown as Record<string, unknown>;
          for (const field of Object.keys(ctx.rotation?.resizeTo(resize.element, resize.frame).fields ?? {})) {
            ctx.document.set(resize.id, field, origin[field]);
          }
          writeFields(ctx, resize.id, resize.element.bounds, ALL_FIELDS);
        } else {
          for (const [id, member] of resize.members) writeFields(ctx, id, member.bounds, ALL_FIELDS);
        }
        resize = undefined;
        return true;
      }
      if (drag !== undefined) {
        // A cancelled drag puts every element back where the press found it.
        for (const [id, origin] of drag.origins) writeFields(ctx, id, origin, DRAG_FIELDS);
        guides = [];
        drag = undefined;
        return true;
      }
      if (marquee !== undefined) {
        marquee = undefined;
        return true;
      }
      return false;
    },

    deactivate(): void {
      // Nothing to roll back here: `registry.use` runs `cancel` before this, which restores the
      // origins of a resize or drag that was in progress. By the time deactivate runs the state is settled, so
      // dropping the gesture records is all that is left.
      resize = undefined;
      turn = undefined;
      drag = undefined;
      guides = [];
      marquee = undefined;
    },

    drawOverlay(ctx: CanvasRenderingContext2D, _camera, view: ToolView<T>): void {
      if (guides.length > 0) {
        ctx.strokeStyle = GUIDE_COLOUR;
        ctx.lineWidth = 1 / view.camera.scale;
        ctx.setLineDash([]);
        ctx.beginPath();
        for (const line of guides) {
          if (line.axis === "x") {
            ctx.moveTo(line.at, line.from);
            ctx.lineTo(line.at, line.to);
          } else {
            ctx.moveTo(line.from, line.at);
            ctx.lineTo(line.to, line.at);
          }
        }
        ctx.stroke();
      }
      if (marquee === undefined) return;
      const box = boxBetween(marquee.start, marquee.end);
      const scale = view.camera.scale;
      const style = view.selectionStyle;
      if (style !== undefined && style.marqueeFill !== "transparent") {
        ctx.fillStyle = style.marqueeFill;
        ctx.fillRect(box.x, box.y, box.width, box.height);
      }
      ctx.strokeStyle = style?.marqueeStroke ?? SELECTION_COLOUR;
      ctx.lineWidth = (style?.marqueeWidthPx ?? MARQUEE_HALF_WIDTH * 2) / scale;
      ctx.setLineDash((style?.marqueeDashPx ?? [6, 4]).map((dash) => dash / scale));
      ctx.strokeRect(box.x, box.y, box.width, box.height);
    },

    overlayBounds(view: ToolView<T>): Rect | undefined {
      if (guides.length > 0) {
        const reach = 1 / view.camera.scale;
        const boxes = guides.map((line) =>
          line.axis === "x"
            ? { x: line.at - reach, y: line.from - reach, width: reach * 2, height: line.to - line.from + reach * 2 }
            : { x: line.from - reach, y: line.at - reach, width: line.to - line.from + reach * 2, height: reach * 2 },
        );
        return unionBoxes(boxes) ?? NO_AREA;
      }
      if (marquee === undefined) return NO_AREA;
      // Where it painted last frame is the composer's job: its overlayBounds unions the painted
      // area across every layer, in one place.
      const halfWidth = (view.selectionStyle?.marqueeWidthPx ?? MARQUEE_HALF_WIDTH * 2) / 2;
      return outset(boxBetween(marquee.start, marquee.end), halfWidth / view.camera.scale);
    },
  };
}

/** What a marquee box touches: selection roots, or the elements themselves with Ctrl or ⌘. */
function marqueeHits<T extends CanvasElement>(ctx: ToolContext<T>, box: Rect, deep: boolean): readonly string[] {
  // `list` may over-answer; intersectRects is the rule that says what the marquee touches.
  const found = ctx.document
    .list(box)
    .filter((element) => intersectRects(element.bounds, box) !== undefined)
    .filter((element) => ctx.structure.containerOf(element.id) !== "group")
    .map((element) => (deep ? element.id : ctx.structure.selectionRoot(element.id)));
  return [...new Set(found)];
}
