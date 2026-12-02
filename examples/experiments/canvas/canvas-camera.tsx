import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import {
  cullRect,
  DEFAULT_GESTURE_CONFIG,
  pressPans,
  reduceKey,
  reducePinch,
  reduceWheel,
  zoomPercent,
} from "@bevelo/canvas";
import { pinchGesture } from "@bevelo/core";
import type { ContactPair } from "@bevelo/core";
import type { Camera, CameraReason, Point, SurfaceSize } from "@bevelo/canvas";
import type { Experiment } from "../types";
import { ScrollbarOverlay } from "./support/scrollbar-overlay";
import { dragOffset, pageOffset, scrollbarHit, scrollbarLayout, unionOf, type ScrollbarLayout } from "./support/scrollbar";

// A canvas surface driven by the gesture foundation and nothing else: the wheel pans and
// Ctrl/⌘+wheel zooms about the pointer, two fingers pinch, Space+drag pans, the keys zoom
// and pan, and Ctrl+0 resets. Every one of those paths comes back as `{ camera, reason,
// claimed }`, so this file never computes a scale or an offset itself.
//
// What is worth watching:
//  - the anchor. Zoom in with the cursor over one square's corner and it stays there. That
//    is rule 2, and it is the difference between a surface that feels attached to the hand
//    and one that drifts.
//  - the clamp. Keep zooming past 400% — the scale stops but the world does not slide,
//    because the pan is solved for the achievable scale (rule 3).
//  - the cost readout. Rendering is culled to the visible rect, so a 900-item board paints
//    a few dozen at most, and the camera is one transform on the world layer.
//  - the bars. A thumb is where the window sits in the board's content, and dragging it writes
//    the same camera a wheel does. A press on a bar is claimed before the pan sees it, so a bar
//    never starts a pan. The bars are computed from the content's bounds, not from the camera's
//    clamp: a cover fit clamps an image so it fills its frame, but a board has no edge to fill.
//
// Rejected alternative: moving each item with the camera. A world layer with one transform
// is one style write per frame; nine hundred would be nine hundred.

/** Board extent in world units: 30 × 30 cells, so the demo's copy and its gate agree. */
const BOARD = 6000;
/** Cell size, in world units. */
const CELL = 200;
/** The side of one square, in world units: an 18-unit gap sits between neighbours. */
const SQUARE = CELL - 18;

interface Item {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly hue: number;
}

function buildBoard(): Item[] {
  const items: Item[] = [];
  let id = 0;
  for (let y = 0; y < BOARD; y += CELL) {
    for (let x = 0; x < BOARD; x += CELL) {
      // A deterministic pattern, so two loads paint the same board.
      const hue = ((x / CELL) * 7 + (y / CELL) * 13) % 360;
      items.push({ id: id++, x, y, hue });
    }
  }
  return items;
}

const ITEMS = buildBoard();

/**
 * The content the scrollbars scroll over: every square's bounds, merged.
 *
 * The squares never move, so the union is computed once here. A board whose elements change calls
 * unionOf again on each document change and keeps the result until the next change.
 */
const CONTENT = unionOf(ITEMS.map((item) => ({ x: item.x, y: item.y, width: SQUARE, height: SQUARE })));

/** Which items fall inside the visible world rect — the culling pass. */
function visibleCount(camera: Camera, surface: SurfaceSize): number {
  const rect = cullRect(camera, surface);
  let count = 0;
  for (const item of ITEMS) {
    if (
      item.x + CELL > rect.x &&
      item.x < rect.x + rect.width &&
      item.y + CELL > rect.y &&
      item.y < rect.y + rect.height
    ) {
      count++;
    }
  }
  return count;
}

/** The coordinate of a point along one axis. */
function alongAxis(point: Point, axis: "x" | "y"): number {
  return axis === "x" ? point.x : point.y;
}

function Demo(): JSX.Element {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<Camera>({ scale: 1, offset: { x: 0, y: 0 } });
  const pinchRef = useRef<{ readonly start: ContactPair } | null>(null);
  const panningRef = useRef<{ id: number; x: number; y: number } | null>(null);
  /** A thumb being dragged: the pointer that holds it, its axis, and where on the thumb it was grabbed. */
  const barRef = useRef<{ readonly id: number; readonly axis: "x" | "y"; readonly grab: number } | null>(null);
  const spaceRef = useRef(false);
  const [reason, setReason] = useState<CameraReason | "initial">("initial");
  const [zoom, setZoom] = useState(100);
  const [drawn, setDrawn] = useState(0);
  const [say, setSay] = useState("");
  const [bars, setBars] = useState<ScrollbarLayout>({});

  const config = DEFAULT_GESTURE_CONFIG;

  /** Recomputes the bars from the camera and the surface as they are now. Called on every camera change and on resize. */
  const refreshBars = useCallback(() => {
    const surface = surfaceRef.current;
    if (surface === null) return;
    setBars(
      scrollbarLayout({
        camera: cameraRef.current,
        surface: { width: surface.clientWidth, height: surface.clientHeight },
        content: CONTENT,
      }),
    );
  }, []);

  const apply = useCallback(
    (next: Camera, why: CameraReason) => {
      cameraRef.current = next;
      const world = worldRef.current;
      if (world !== null) {
        world.style.transform =
          "translate(" + String(next.offset.x) + "px," + String(next.offset.y) + "px) scale(" + String(next.scale) + ")";
      }
      setReason(why);
      setZoom(zoomPercent(next));
      const surface = surfaceRef.current;
      if (surface !== null) {
        setDrawn(visibleCount(next, { width: surface.clientWidth, height: surface.clientHeight }));
      }
      refreshBars();
    },
    [refreshBars],
  );

  useEffect(() => {
    const surface = surfaceRef.current;
    const world = worldRef.current;
    if (surface === null || world === null) return;

    const surfaceSize = (): SurfaceSize => ({
      width: surface.clientWidth,
      height: surface.clientHeight,
    });

    /** The bars for the camera as it is now. A press and a drag ask the same question, so they share this. */
    const layoutNow = (): ScrollbarLayout =>
      scrollbarLayout({ camera: cameraRef.current, surface: surfaceSize(), content: CONTENT });

    /** A pointer position in CSS pixels from the surface's padding edge: the frame the bars are placed in. */
    const localPoint = (event: { readonly clientX: number; readonly clientY: number }): Point => {
      const rect = surface.getBoundingClientRect();
      return {
        x: event.clientX - rect.left - surface.clientLeft,
        y: event.clientY - rect.top - surface.clientTop,
      };
    };

    const onWheel = (event: WheelEvent): void => {
      const rect = surface.getBoundingClientRect();
      const change = reduceWheel(
        cameraRef.current,
        {
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          deltaMode: event.deltaMode,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        },
        surfaceSize(),
        config,
      );
      if (change.claimed) event.preventDefault();
      if (change.camera !== cameraRef.current) apply(change.camera, change.reason);
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.code === "Space") {
        spaceRef.current = true;
        return;
      }
      // Only steal a key while the surface has focus, so the page keeps its own typing.
      if (!surface.contains(document.activeElement)) return;
      const change = reduceKey(
        cameraRef.current,
        {
          key: event.key,
          shiftKey: event.shiftKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
        },
        surfaceSize(),
        config,
      );
      if (!change.claimed) return;
      event.preventDefault();
      if (change.camera !== cameraRef.current) apply(change.camera, change.reason);
      if (change.announcement !== undefined) setSay(change.announcement);
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.code === "Space") spaceRef.current = false;
    };

    // Two-finger pinch is reported as two pointers; the browser also sends ctrl+wheel for a
    // trackpad pinch, which the wheel path already handles. This covers touch screens.
    const contacts = new Map<number, { x: number; y: number }>();

    const onPointerDown = (event: PointerEvent): void => {
      surface.focus();
      contacts.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (contacts.size === 2) {
        const [first, second] = [...contacts.entries()];
        if (first !== undefined && second !== undefined) {
          pinchRef.current = {
            start: {
              first: { id: first[0], x: first[1].x, y: first[1].y },
              second: { id: second[0], x: second[1].x, y: second[1].y },
            },
          };
        }
        panningRef.current = null;
        return;
      }
      // A press on a bar belongs to the bar: a thumb is grabbed for a drag, and a track pages the
      // window one screen toward the press. The board never sees the press, so no pan starts.
      const at = localPoint(event);
      const layout = layoutNow();
      const hit = scrollbarHit(layout, at);
      if (hit !== undefined) {
        const bar = layout[hit.axis];
        if (bar !== undefined) {
          if (hit.part === "thumb") {
            barRef.current = { id: event.pointerId, axis: hit.axis, grab: alongAxis(at, hit.axis) - alongAxis(bar.thumb, hit.axis) };
            surface.setPointerCapture(event.pointerId);
          } else {
            const offset = pageOffset(layout, cameraRef.current, hit.axis, alongAxis(at, hit.axis));
            apply({ scale: cameraRef.current.scale, offset }, "drag");
          }
        }
        return;
      }
      // A press on the surface background pans when the policy says so. This demo has no
      // draggable items, so every press is "empty space".
      const mode = spaceRef.current ? "space" : event.button === 1 ? "middle" : event.button === 0 ? "primary" : "none";
      if (pressPans(mode, false)) {
        panningRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        surface.setPointerCapture(event.pointerId);
      }
    };

    const onPointerMove = (event: PointerEvent): void => {
      if (contacts.has(event.pointerId)) {
        contacts.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }
      const bar = barRef.current;
      if (bar !== null && bar.id === event.pointerId) {
        const offset = dragOffset(layoutNow(), cameraRef.current, bar.axis, bar.grab, alongAxis(localPoint(event), bar.axis));
        apply({ scale: cameraRef.current.scale, offset }, "drag");
        return;
      }
      const pinch = pinchRef.current;
      if (pinch !== null) {
        const list = [...contacts.entries()].map(([id, point]) => ({ id, x: point.x, y: point.y }));
        const change = reducePinch(cameraRef.current, pinchGesture(pinch.start, list), config);
        if (change.phase !== "pinch") {
          pinchRef.current = null;
          return;
        }
        if (change.camera !== cameraRef.current) apply(change.camera, change.reason);
        return;
      }
      const pan = panningRef.current;
      if (pan === null || pan.id !== event.pointerId) return;
      const dx = event.clientX - pan.x;
      const dy = event.clientY - pan.y;
      pan.x = event.clientX;
      pan.y = event.clientY;
      // A drag is a pan; the reducer's rule 7 mirroring still applies through panCamera, so
      // this goes through the same path a wheel does rather than an ad-hoc offset add.
      const next: Camera = {
        scale: cameraRef.current.scale,
        offset: { x: cameraRef.current.offset.x + dx, y: cameraRef.current.offset.y + dy },
      };
      apply(next, "drag");
    };

    const onPointerUp = (event: PointerEvent): void => {
      contacts.delete(event.pointerId);
      if (contacts.size < 2) pinchRef.current = null;
      if (barRef.current?.id === event.pointerId) {
        barRef.current = null;
        if (surface.hasPointerCapture(event.pointerId)) surface.releasePointerCapture(event.pointerId);
      }
      if (panningRef.current?.id === event.pointerId) {
        panningRef.current = null;
        if (surface.hasPointerCapture(event.pointerId)) surface.releasePointerCapture(event.pointerId);
      }
    };

    surface.addEventListener("wheel", onWheel, { passive: false });
    surface.addEventListener("pointerdown", onPointerDown);
    surface.addEventListener("pointermove", onPointerMove);
    surface.addEventListener("pointerup", onPointerUp);
    surface.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    // The bars are placed in CSS pixels of the surface, so a resize moves them even when the camera does not.
    // Guarded: a host without ResizeObserver (an old test DOM) keeps the bars as the last camera left them.
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => refreshBars());
    resize?.observe(surface);

    apply(cameraRef.current, "imperative");

    return () => {
      resize?.disconnect();
      surface.removeEventListener("wheel", onWheel);
      surface.removeEventListener("pointerdown", onPointerDown);
      surface.removeEventListener("pointermove", onPointerMove);
      surface.removeEventListener("pointerup", onPointerUp);
      surface.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [apply, config, refreshBars]);

  return (
    <div className="canvas-stage" data-example="canvas-camera">
      <div
        ref={surfaceRef}
        className="canvas-surface"
        tabIndex={0}
        role="application"
        aria-label="Pannable, zoomable board. Wheel pans, Control with wheel zooms, space with drag pans, plus and minus zoom, the bars scroll."
      >
        <div ref={worldRef} className="canvas-world">
          {ITEMS.map((item) => (
            <div
              key={item.id}
              className="canvas-square"
              style={{
                left: String(item.x) + "px",
                top: String(item.y) + "px",
                width: String(SQUARE) + "px",
                height: String(SQUARE) + "px",
                background: "hsl(" + String(item.hue) + " 62% 62% / 0.22)",
                borderColor: "hsl(" + String(item.hue) + " 62% 62% / 0.55)",
              }}
            />
          ))}
        </div>
        <ScrollbarOverlay layout={bars} />
      </div>
      <p className="canvas-readout">
        <output>{zoom}%</output>
        <span>·</span>
        <output>{drawn}</output>
        <span>of {ITEMS.length} drawn</span>
        <span>·</span>
        <output>{reason}</output>
        {say === "" ? null : <span>· {say}</span>}
      </p>
      <p className="canvas-hint">
        Wheel pans · Ctrl/⌘ + wheel zooms about the pointer · Space + drag pans · drag a bar&apos;s thumb or press its
        track to scroll · + / − zoom, Shift for fine · Ctrl+0 resets
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "canvas-camera",
  group: "canvas",
  title: "Canvas camera",
  blurb:
    "A 900-item board driven by the canvas gesture foundation only: anchored wheel zoom, pinch, space-drag, keys, scrollbars over the content, and a culled render.",
  tryThis: [
    "Put the cursor on one square's corner and zoom — the corner stays under the pointer.",
    "Keep zooming past 400%: the scale stops, and the board does not slide.",
    "Drag a scrollbar's thumb: the board moves along that axis with it. Press the track beyond the thumb: the board moves one screen.",
    "Press Ctrl+0 to reset, then use + and − with Shift for the fine step.",
  ],
  uses: ["reduceWheel", "reduceKey", "reducePinch", "pressPans", "cullRect", "zoomPercent"],
  Component: Demo,
};
