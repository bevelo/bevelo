// Free 2-D drag: the pointer's delta, live, as CSS custom properties.
//
// `createMove` is for moving *position*, where `@bevelo/dnd` moves
// *order*: a selected shape on a board, a crop frame, a sticker on a
// photo. During the gesture the element carries `--move-dx`/`--move-dy`
// (written straight to `style`, since custom properties are not
// attributes and never reach the patcher), `move` sees every constrained
// delta for hosts that preview elsewhere, and `commit` fires once on
// release with the total — the only moment a position becomes state.
//
// Multi-select is the host's composition, not the factory's: `delta()`
// and the `move` callback hand every selected element the same numbers,
// and `foundation/direct-manipulation/drag` already constrains them
// (axis lock, aspect, grid) before they arrive.
//
// @experimental — the shape may change in any minor release; it becomes
// @stable when a component ships on it.

import { atom } from "../signal";
import type { Cleanup, ReadonlySignal } from "../signal";
import type { Point } from "../foundation/direct-manipulation/geometry";
import { dragDelta } from "../foundation/direct-manipulation/drag";
import type { DragConstraints } from "../foundation/direct-manipulation/drag";

const MOVE_X = "--move-dx";
const MOVE_Y = "--move-dy";
const ZERO: Point = { x: 0, y: 0 };

/** Options for {@link createMove}. */
export interface MoveOptions {
  /**
   * The live path: every constrained delta while the pointer travels.
   * Called after the custom properties are written.
   */
  readonly move?: (delta: Point) => void;
  /**
   * The commit path: the total constrained delta on release. A cancelled
   * gesture commits nothing — the host decides where the element rests.
   */
  readonly commit?: (delta: Point) => void;
  /** Constraints read per move (a Shift axis lock lives here). */
  readonly constraints?: () => DragConstraints;
  /** Whether input is refused right now, read per press. */
  readonly disabled?: () => boolean;
}

/** Options for {@link Move.bind}. */
export interface MoveBindOptions {
  /**
   * Where the draft custom properties go. Default: the bound element.
   * A multi-select host returns every selected element so they all
   * translate together; the prior inline values are restored on release.
   */
  readonly targets?: () => readonly Element[];
}

/** The behaviour object {@link createMove} returns. */
export interface Move {
  /** Whether a drag is in flight. */
  readonly dragging: ReadonlySignal<boolean>;
  /** The current constrained delta; `{x:0,y:0}` at rest. */
  readonly delta: ReadonlySignal<Point>;
  /**
   * Wires pointer drag to `element`. The same element binds once; a
   * second bind is a no-op. Returns the cleanup.
   */
  bind(element: Element, options?: MoveBindOptions): Cleanup;
  /** Ends every live drag and refuses new ones. Idempotent. */
  dispose(): void;
}

interface Session {
  readonly element: Element;
  readonly targets: readonly Element[];
  readonly pointerId: number;
  /** The button that started the drag; only its release ends the session. */
  readonly button: number;
  readonly startX: number;
  readonly startY: number;
  readonly doc: Document;
  readonly restore: Array<() => void>;
}

/**
 * Creates the move behaviour. DOM-free until `bind` — safe inside
 * `setup()` during `describe()` (SSR) and inside `create()` before mount.
 */
export function createMove(options: MoveOptions = {}): Move {
  const dragging = atom(false);
  const delta = atom<Point>(ZERO);
  const bound = new WeakSet<Element>();
  const live = new Set<() => void>();
  let session: Session | null = null;
  let disposed = false;

  const writeVars = (targets: readonly Element[], d: Point): void => {
    for (const target of targets) {
      const style = (target as HTMLElement).style;
      if (style === undefined) {
        continue;
      }
      style.setProperty(MOVE_X, `${d.x}px`);
      style.setProperty(MOVE_Y, `${d.y}px`);
    }
  };

  const remember = (s: Session, element: Element): void => {
    const style = (element as HTMLElement).style;
    if (style === undefined) {
      return;
    }
    const priorX = style.getPropertyValue(MOVE_X);
    const priorY = style.getPropertyValue(MOVE_Y);
    s.restore.push(() => {
      if (priorX === "") {
        style.removeProperty(MOVE_X);
      } else {
        style.setProperty(MOVE_X, priorX);
      }
      if (priorY === "") {
        style.removeProperty(MOVE_Y);
      } else {
        style.setProperty(MOVE_Y, priorY);
      }
    });
  };

  const endSession = (s: Session): void => {
    s.doc.removeEventListener("pointermove", onPointerMove, true);
    s.doc.removeEventListener("pointerup", onPointerUp, true);
    s.doc.removeEventListener("pointercancel", onPointerCancel, true);
    for (const restore of s.restore) {
      restore();
    }
    live.delete(endLive);
    if (session === s) {
      session = null;
    }
    delta.set(ZERO);
    dragging.set(false);
  };

  const endLive = (): void => {
    if (session !== null) {
      endSession(session);
    }
  };

  const track = (e: PointerEvent, s: Session): Point => {
    const d = dragDelta(
      { x: e.clientX - s.startX, y: e.clientY - s.startY },
      options.constraints?.(),
    );
    delta.set(d);
    writeVars(s.targets, d);
    options.move?.(d);
    return d;
  };

  function onPointerMove(event: Event): void {
    const s = session;
    if (s === null) {
      return;
    }
    const e = event as PointerEvent;
    if (e.pointerId !== s.pointerId) {
      return;
    }
    track(e, s);
  }

  function onPointerUp(event: Event): void {
    const s = session;
    if (s === null) {
      return;
    }
    const e = event as PointerEvent;
    if (e.pointerId !== s.pointerId || e.button !== s.button) {
      return;
    }
    const total = track(e, s);
    endSession(s);
    options.commit?.(total);
  }

  function onPointerCancel(event: Event): void {
    const s = session;
    if (s === null) {
      return;
    }
    const e = event as PointerEvent;
    if (e.pointerId !== s.pointerId) {
      return;
    }
    endSession(s);
  }

  const start = (event: PointerEvent, element: Element, targets: readonly Element[]): boolean => {
    if (disposed || session !== null || options.disabled?.() === true) {
      return false;
    }
    if (event.isPrimary === false) {
      return false;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return false;
    }
    const s: Session = {
      element,
      targets,
      pointerId: event.pointerId,
      button: event.button,
      startX: event.clientX,
      startY: event.clientY,
      doc: element.ownerDocument,
      restore: [],
    };
    for (const target of targets) {
      remember(s, target);
    }
    session = s;
    live.add(endLive);
    dragging.set(true);
    delta.set(ZERO);
    s.doc.addEventListener("pointermove", onPointerMove, true);
    s.doc.addEventListener("pointerup", onPointerUp, true);
    s.doc.addEventListener("pointercancel", onPointerCancel, true);
    return true;
  };

  return {
    dragging,
    delta,
    bind(element, bindOptions = {}) {
      if (disposed || bound.has(element)) {
        return () => {};
      }
      bound.add(element);
      const onPointerDown = (event: Event): void => {
        if (typeof PointerEvent === "undefined" || !(event instanceof PointerEvent)) {
          return;
        }
        start(event, element, bindOptions.targets?.() ?? [element]);
      };
      element.addEventListener("pointerdown", onPointerDown, true);
      return () => {
        element.removeEventListener("pointerdown", onPointerDown, true);
        if (session !== null && session.element === element) {
          endSession(session);
        }
      };
    },
    dispose() {
      disposed = true;
      endLive();
    },
  };
}
