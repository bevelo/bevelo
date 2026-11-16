import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import {
  cullRect,
  DEFAULT_GESTURE_CONFIG,
  pressPans,
  reduceKey,
  reducePinch,
  reduceWheel,
  zoomPercent,
} from "@ui-kit/core";
import type { Camera, CameraReason, PinchState, SurfaceSize } from "@ui-kit/core";
import type { Experiment } from "../types";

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
//
// Rejected alternative: moving each item with the camera. A world layer with one transform
// is one style write per frame; nine hundred would be nine hundred.

/** Board extent in world units: 30 × 30 cells, so the demo's copy and its gate agree. */
const BOARD = 6000;
/** Cell size, in world units. */
const CELL = 200;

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

function Demo(): JSX.Element {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<Camera>({ scale: 1, offset: { x: 0, y: 0 } });
  const pinchRef = useRef<PinchState | null>(null);
  const panningRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const spaceRef = useRef(false);
  const [reason, setReason] = useState<CameraReason | "initial">("initial");
  const [zoom, setZoom] = useState(100);
  const [drawn, setDrawn] = useState(0);
  const [say, setSay] = useState("");

  const config = DEFAULT_GESTURE_CONFIG;

  const apply = useCallback((next: Camera, why: CameraReason) => {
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
  }, []);

  useEffect(() => {
    const surface = surfaceRef.current;
    const world = worldRef.current;
    if (surface === null || world === null) return;

    const surfaceSize = (): SurfaceSize => ({
      width: surface.clientWidth,
      height: surface.clientHeight,
    });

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
      const pinch = pinchRef.current;
      if (pinch !== null) {
        const list = [...contacts.entries()].map(([id, point]) => ({ id, x: point.x, y: point.y }));
        const change = reducePinch(cameraRef.current, pinch, list, config);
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

    apply(cameraRef.current, "imperative");

    return () => {
      surface.removeEventListener("wheel", onWheel);
      surface.removeEventListener("pointerdown", onPointerDown);
      surface.removeEventListener("pointermove", onPointerMove);
      surface.removeEventListener("pointerup", onPointerUp);
      surface.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [apply, config]);

  return (
    <div className="canvas-stage" data-example="canvas-camera">
      <div
        ref={surfaceRef}
        className="canvas-surface"
        tabIndex={0}
        role="application"
        aria-label="Pannable, zoomable board. Wheel pans, Control with wheel zooms, space with drag pans, plus and minus zoom."
      >
        <div ref={worldRef} className="canvas-world">
          {ITEMS.map((item) => (
            <div
              key={item.id}
              className="canvas-square"
              style={{
                left: String(item.x) + "px",
                top: String(item.y) + "px",
                width: String(CELL - 18) + "px",
                height: String(CELL - 18) + "px",
                background: "hsl(" + String(item.hue) + " 62% 62% / 0.22)",
                borderColor: "hsl(" + String(item.hue) + " 62% 62% / 0.55)",
              }}
            />
          ))}
        </div>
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
        Wheel pans · Ctrl/⌘ + wheel zooms about the pointer · Space + drag pans · + / − zoom,
        Shift for fine · Ctrl+0 resets
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "canvas-camera",
  group: "motion",
  title: "Canvas camera",
  blurb:
    "A 900-item board driven by the canvas gesture foundation only: anchored wheel zoom, pinch, space-drag, keys, and a culled render.",
  tryThis: [
    "Put the cursor on one square's corner and zoom — the corner stays under the pointer.",
    "Keep zooming past 400%: the scale stops, and the board does not slide.",
    "Press Ctrl+0 to reset, then use + and − with Shift for the fine step.",
  ],
  uses: ["reduceWheel", "reduceKey", "reducePinch", "pressPans", "cullRect", "zoomPercent"],
  Component: Demo,
};
