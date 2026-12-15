// Shared hover-popup intent helpers: keyboard-focus provenance and the safe
// pointer region between a trigger and its panel. These are runtime behavior,
// not tooltip component state, so they must not import the tooltip primitive.
//
// Internal module: not a public subpath.

import { trackInputModality } from "../foundation/focus/focus-visible";
import type { InputModalityTracker } from "../foundation/focus/focus-visible";

interface FocusSource {
  readonly modality: InputModalityTracker;
  lastKey: string;
  windowLeft: boolean;
}

const focusSources = /* @__PURE__ */ new WeakMap<Document, FocusSource>();

// Keys that press or dismiss something: focus that follows them is a popup
// moving focus in or handing it back, not the user travelling with the keyboard.
const ACTIVATING_KEYS = /* @__PURE__ */ new Set(["Enter", " ", "Escape"]);

/**
 * Starts telling keyboard focus apart in `doc`. Call it when a trigger mounts,
 * before the focus it has to judge can arrive. Safe to call often.
 */
export function trackKeyboardFocus(doc: Document): void {
  if (focusSources.has(doc)) {
    return;
  }
  const source: FocusSource = {
    modality: trackInputModality(doc),
    lastKey: "",
    windowLeft: false,
  };
  focusSources.set(doc, source);
  doc.addEventListener(
    "keydown",
    (event) => {
      if (!event.isTrusted) {
        return;
      }
      source.lastKey = event.key;
      source.windowLeft = false;
    },
    true,
  );
  doc.addEventListener("pointerdown", () => (source.windowLeft = false), true);
  doc.defaultView?.addEventListener("blur", (event) => {
    if (event.target === doc.defaultView) {
      source.windowLeft = true;
    }
  });
}

/**
 * Whether focus that just landed in `doc` came from the keyboard: the last
 * input was a key, it did not press or dismiss anything, and the window has
 * not been left since.
 */
export function isKeyboardFocus(doc: Document): boolean {
  const source = focusSources.get(doc);
  return (
    source !== undefined &&
    source.modality.current === "keyboard" &&
    !source.windowLeft &&
    !ACTIVATING_KEYS.has(source.lastKey)
  );
}

interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

const cross = (a: Point, b: Point, c: Point): number =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function convexHull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: readonly Point[]): Point[] => {
    const chain: Point[] = [];
    for (const point of list) {
      while (chain.length >= 2 && cross(chain[chain.length - 2]!, chain[chain.length - 1]!, point) <= 0) {
        chain.pop();
      }
      chain.push(point);
    }
    chain.pop();
    return chain;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/**
 * The area a pointer may cross between a trigger and its overlay: either box,
 * or anywhere between them, as the convex hull of both grown by `padding`.
 */
export function pointerBridge(trigger: Box, panel: Box, padding = 4): (x: number, y: number) => boolean {
  const corners = [trigger, panel].flatMap((box) => [
    { x: box.left - padding, y: box.top - padding },
    { x: box.right + padding, y: box.top - padding },
    { x: box.right + padding, y: box.bottom + padding },
    { x: box.left - padding, y: box.bottom + padding },
  ]);
  const hull = convexHull(corners);
  return (x, y) => {
    for (let index = 0; index < hull.length; index++) {
      const from = hull[index]!;
      const to = hull[(index + 1) % hull.length]!;
      if ((to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x) < 0) {
        return false;
      }
    }
    return true;
  };
}
