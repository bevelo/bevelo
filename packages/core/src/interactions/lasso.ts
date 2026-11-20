// The lasso: drag on empty space, select what the rectangle touches.
//
// `createLasso` is the DOM half of `foundation/selection/marquee` — the
// pure geometry (`selectionRect`, `idsInMarquee`, touch/contain modes)
// was already settled; what was missing is the gesture that feeds it.
// The perf contract is the design's: `items()` is called **once** when
// the press lands, never per frame — a canvas of a thousand nodes pays
// N `getBoundingClientRect` reads at gesture start and zero after,
// because item boxes do not move under a stationary lasso.
//
// Presses inside `ignore` (the items themselves, handles, other
// controls) never start a lasso — dragging a node moves the node, it
// does not select. Coordinates are client space: `items()` returns
// `getBoundingClientRect`-space boxes, so no scroll or offset math
// leaks into the gesture.
//
// @experimental — the shape may change in any minor release; it becomes
// @stable when a component ships on it.

import { atom } from "../signal";
import type { Cleanup, ReadonlySignal } from "../signal";
import type { AttrSink } from "../attaching";
import { idsInMarquee, selectionRect } from "../foundation/selection/marquee";
import type { MarqueeItem, MarqueeMode, MarqueeOptions, SelectionRect } from "../foundation/selection/marquee";
import { closestPart, directAttrs } from "./shared";

/** Options for {@link createLasso}. */
export interface LassoOptions {
  /**
   * The selectable items' boxes in client coordinates, resolved **once**
   * per gesture — at the press, not per move. A host with a virtualized
   * or windowed surface returns the boxes it currently has; the lasso
   * cannot select what it cannot see, which is honest.
   */
  readonly items: () => readonly MarqueeItem[];
  /**
   * The live path: the selected ids on every move and once more on
   * release. `base` ids (Shift-drag) stay in front, per `idsInMarquee`.
   */
  readonly change?: (ids: readonly string[]) => void;
  /** `touch` selects overlap, `contain` selects enclosure. @default "touch" */
  readonly mode?: MarqueeMode;
  /** Keys selected before the drag; a Shift-drag keeps them. */
  readonly base?: () => readonly string[];
  /** Whether input is refused right now, read per press. */
  readonly disabled?: () => boolean;
}

/** Options for {@link Lasso.bind}. */
export interface LassoBindOptions {
  /**
   * Presses inside a match never start a lasso — items, handles, inputs.
   * Resolved per press, so lazily-mounted content is covered.
   */
  readonly ignore?: string;
  /** Where the transient `data-lasso-active` marker goes while dragging.
   * Default: direct writes. `attach()` passes `restoringAttrs()`. */
  readonly attrs?: AttrSink;
}

/** The behaviour object {@link createLasso} returns. */
export interface Lasso {
  /** Whether a lasso gesture is in flight. */
  readonly active: ReadonlySignal<boolean>;
  /** The current marquee rectangle in client coordinates; undefined at rest. */
  readonly rect: ReadonlySignal<SelectionRect | undefined>;
  /** The ids the current rectangle selects; empty at rest. */
  readonly selected: ReadonlySignal<readonly string[]>;
  /** Drops the committed rect and selection after the host consumed them. */
  clear(): void;
  /**
   * Wires press-drag-release to `scope`. The press must land outside
   * `ignore`; items resolve at press time through `items()`.
   */
  bind(scope: Element | Document, options?: LassoBindOptions): Cleanup;
  /** Releases internal state and any live gesture. Idempotent. */
  dispose(): void;
}

interface Session {
  readonly scope: Element | Document;
  readonly doc: Document;
  readonly sink: AttrSink;
  /** The pointer and button that started the lasso; only they may move or end it. */
  readonly pointerId: number;
  readonly button: number;
  readonly from: { x: number; y: number };
  readonly items: readonly MarqueeItem[];
  readonly marquee: MarqueeOptions;
}

/**
 * Creates the lasso behaviour. DOM-free until `bind` — safe inside
 * `setup()` during `describe()` (SSR) and inside `create()` before mount.
 */
export function createLasso(options: LassoOptions): Lasso {
  const active = atom(false);
  const rect = atom<SelectionRect | undefined>(undefined);
  const selected = atom<readonly string[]>([]);
  const bound = new WeakSet<Element | Document>();
  let session: Session | null = null;
  let disposed = false;

  const compute = (s: Session, x: number, y: number): void => {
    const box = selectionRect(s.from, { x, y });
    rect.set(box);
    const ids = idsInMarquee(box, s.items, s.marquee);
    selected.set(ids);
    options.change?.(ids);
  };

  const endSession = (commit: boolean): void => {
    const s = session;
    if (s === null) {
      return;
    }
    session = null;
    s.doc.removeEventListener("pointermove", onPointerMove, true);
    s.doc.removeEventListener("pointerup", onPointerUp, true);
    s.doc.removeEventListener("pointercancel", onPointerCancel, true);
    s.sink.set(s.scope as Element, "data-lasso-active", undefined);
    active.set(false);
    if (!commit) {
      rect.set(undefined);
      selected.set([]);
    }
    // On commit the last rect/selected stay readable — the host clears
    // them when it has consumed the selection.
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
    compute(s, e.clientX, e.clientY);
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
    compute(s, e.clientX, e.clientY);
    endSession(true);
  }

  function onPointerCancel(event: Event): void {
    const s = session;
    if (s === null) {
      return;
    }
    if ((event as PointerEvent).pointerId !== s.pointerId) {
      return;
    }
    endSession(false);
  }

  const start = (event: PointerEvent, scope: Element | Document, ignore: string | undefined, sink: AttrSink): boolean => {
    if (disposed || session !== null || options.disabled?.() === true) {
      return false;
    }
    if (event.isPrimary === false) {
      return false;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return false;
    }
    const target = event.target;
    if (!(target instanceof Element)) {
      return false;
    }
    if (ignore !== undefined && closestPart(target, ignore, scope) !== undefined) {
      return false;
    }
    const items = options.items();
    const base = event.shiftKey ? options.base?.() : undefined;
    const marquee: MarqueeOptions = {
      ...(options.mode === undefined ? {} : { mode: options.mode }),
      ...(base === undefined || base.length === 0 ? {} : { base }),
    };
    session = {
      scope,
      doc: scope instanceof Document ? scope : scope.ownerDocument,
      sink,
      pointerId: event.pointerId,
      button: event.button,
      from: { x: event.clientX, y: event.clientY },
      items,
      marquee,
    };
    active.set(true);
    sink.set(scope as Element, "data-lasso-active", "");
    session.doc.addEventListener("pointermove", onPointerMove, true);
    session.doc.addEventListener("pointerup", onPointerUp, true);
    session.doc.addEventListener("pointercancel", onPointerCancel, true);
    compute(session, event.clientX, event.clientY);
    return true;
  };

  return {
    active,
    rect,
    selected,
    bind(scope, bindOptions = {}) {
      if (disposed || bound.has(scope)) {
        return () => {};
      }
      bound.add(scope);
      const sink = bindOptions.attrs ?? directAttrs;
      const onPointerDown = (event: Event): void => {
        if (typeof PointerEvent === "undefined" || !(event instanceof PointerEvent)) {
          return;
        }
        start(event, scope, bindOptions.ignore, sink);
      };
      scope.addEventListener("pointerdown", onPointerDown, true);
      return () => {
        scope.removeEventListener("pointerdown", onPointerDown, true);
        if (session !== null && session.scope === scope) {
          endSession(false);
        }
        sink.restore?.();
      };
    },
    clear() {
      rect.set(undefined);
      selected.set([]);
    },
    dispose() {
      disposed = true;
      endSession(false);
    },
  };
}
