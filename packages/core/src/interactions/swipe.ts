// Swipe-to-reveal: the DOM half of the behaviour whose decisions live in
// foundation/direct-manipulation/swipe.ts.
//
// One object, three front doors. `createSwipeActions` is the behaviour:
// signal state, api verbs, one `bind()` that owns every listener. A
// `defineComponent` calls it in setup() and binds in mount(); `attach()`
// reaches the same object through `attachedSwipeRow`; a test drives the api
// directly. The gesture itself is delegated — one pointerdown on the scope,
// parts resolved inside the row at gesture time — so a list that grows a row
// is picked up on the next touch, with no per-row listeners and no
// MutationObserver.
//
// The committed/transient split is the kit's one rule: `data-swipe-open` is
// committed state (the view may render it; the bind projects it onto host
// markup through the AttrSink), while `--swipe-x` and `data-swipe-dragging`
// are gesture-transient and written straight to the elements, never through
// a patch. Per-frame cost is one setProperty.
//
// @experimental — the shape may change in any minor release; it becomes
// @stable when a component ships on it.

import { atom, effect } from "../signal";
import type { Atom, Cleanup, ReadonlySignal } from "../signal";
import { announce as platformAnnounce } from "../platform";
import type { AttrSink, Attachable, AttachContext } from "../attaching";
import { attachable, restoringAttrs } from "../attaching";
import {
  swipeIsFull,
  swipeKeySide,
  swipeOffset,
  swipeRelease,
} from "../foundation/direct-manipulation/swipe";
import type {
  SwipeDraft,
  SwipeOpen,
  SwipeSide,
} from "../foundation/direct-manipulation/swipe";
import { closestPart, directAttrs, isRtl, queryParts } from "./shared";

export type { SwipeDraft, SwipeOpen, SwipeSide, SwipeState } from "../foundation/direct-manipulation/swipe";

/** Options for {@link createSwipeActions}. */
export interface SwipeActionsOptions {
  /** The committed open row, when the host controls it — an atom it owns.
   * Omit for internal state seeded by `defaultOpen`. */
  readonly open?: Atom<SwipeOpen | null>;
  readonly defaultOpen?: SwipeOpen | null;
  /** Fires once per committed open/close, never per frame. */
  readonly onOpenChange?: (open: SwipeOpen | null) => void;
  /**
   * Runs when a swipe travels past `fullSwipe` of the row's width; return
   * true when the action ran — the row then closes instead of staying open.
   * Return false (or omit the option) and the row opens normally.
   */
  readonly onFullSwipe?: (key: string, side: SwipeSide, event: Event) => boolean;
  /** The fraction of row width that counts as a full swipe. */
  readonly fullSwipe?: number;
  /** Whether a row refuses to swipe, by its `keyAttr` value. */
  readonly disabled?: (key: string) => boolean;
  /** px of travel before a press becomes a horizontal swipe. @default 8 */
  readonly slop?: number;
  /** |velocity| in px/ms that makes a release a flick. */
  readonly flickVelocity?: number;
  /**
   * How an element's width is measured. Defaults to
   * `getBoundingClientRect().width`; tests inject a fake because jsdom
   * reports zero for everything.
   */
  readonly widthOf?: (element: Element) => number;
}

/** Options for {@link SwipeActions.bind} / {@link bindSwipeActions}. */
export interface SwipeBindOptions {
  /** Part selectors, resolved lazily inside each row at gesture time.
   * Defaults target the `data-part` names a component's view() emits; the
   * attachable maps them onto `data-swipe-*` host markers. */
  readonly parts?: {
    /** The row element. @default '[data-part="swipe-row"]' */
    readonly row?: string;
    /** The translating element inside the row. @default '[data-part="swipe-content"]' */
    readonly content?: string;
    /** An action tray inside the row; its `data-side` attr names the side. @default '[data-part="swipe-actions"]' */
    readonly actions?: string;
  };
  /** The attribute a row carries its key in. @default "data-value" */
  readonly keyAttr?: string;
  /** Where committed attribute writes go. Default: direct writes (the
   * component path — the instance owns its DOM). `attach()` passes
   * `restoringAttrs()` so host markup comes back on dispose. */
  readonly attrs?: AttrSink;
  /** Announcement sink for open/close. Default: the platform announcer. */
  readonly announce?: (text: string) => void;
}

/** The behaviour object {@link createSwipeActions} returns. */
export interface SwipeActions {
  readonly state: {
    readonly open: ReadonlySignal<SwipeOpen | null>;
    readonly draft: ReadonlySignal<SwipeDraft | null>;
  };
  readonly api: {
    /** Opens a row's side as a committed open. */
    open(key: string, side?: SwipeSide): void;
    /** Closes the open row, if any. */
    close(): void;
    /** Opens the side, or closes when that row and side are already open. */
    toggle(key: string, side?: SwipeSide): void;
    /** The currently open row, if any. */
    current(): SwipeOpen | null;
  };
  /**
   * Wires pointer drag, flick, keyboard and the committed-attribute
   * projection to every row under `scope`. Parts resolve lazily inside each
   * gesture, so rows added later need no re-bind. Returns the cleanup.
   */
  bind(scope: Element | Document, options?: SwipeBindOptions): Cleanup;
  /** Releases internal effects. Idempotent. */
  dispose(): void;
}

const DEFAULT_PARTS = {
  row: '[data-part="swipe-row"]',
  content: '[data-part="swipe-content"]',
  actions: '[data-part="swipe-actions"]',
} as const;

/** The one press in flight. */
interface Gesture {
  readonly row: Element;
  readonly key: string;
  readonly pointerId: number;
  /** The button that started the gesture; only its release ends it. */
  readonly button: number;
  readonly doc: Document;
  readonly startX: number;
  readonly startY: number;
  /** The offset the content visually sits at when the gesture activates —
   * an already-open row's tray width, so the drag continues, not jumps. */
  baseOffset: number;
  startWidth: number;
  endWidth: number;
  rowWidth: number;
  lastX: number;
  lastY: number;
  lastT: number;
  /** px/ms along the offset axis, physical sign. */
  velocity: number;
  offset: number;
  phase: "pending" | "active" | "done";
}

function readTime(event: { readonly timeStamp: number }): number {
  return event.timeStamp > 0 ? event.timeStamp : Date.now();
}

/**
 * Creates the swipe behaviour. DOM-free until `bind` is called — safe inside
 * `setup()` during `describe()` (SSR) and inside `create()` before mount.
 */
export function createSwipeActions(options: SwipeActionsOptions = {}): SwipeActions {
  const openAtom = options.open ?? atom<SwipeOpen | null>(options.defaultOpen ?? null);
  const draftAtom = atom<SwipeDraft | null>(null);
  const slop = options.slop ?? 8;
  const widthOf = options.widthOf ?? ((element: Element) => element.getBoundingClientRect().width);
  let disposed = false;

  const setOpen = (next: SwipeOpen | null): void => {
    const before = openAtom.peek();
    if (before?.key === next?.key && before?.side === next?.side) {
      return;
    }
    openAtom.set(next);
    options.onOpenChange?.(next);
  };

  return {
    state: {
      open: openAtom,
      draft: draftAtom,
    },
    api: {
      open(key, side = "end") {
        setOpen({ key, side });
      },
      close() {
        setOpen(null);
      },
      toggle(key, side = "end") {
        const current = openAtom.peek();
        setOpen(current?.key === key && current.side === side ? null : { key, side });
      },
      current() {
        return openAtom.peek();
      },
    },
    bind(scope, bindOptions = {}) {
      const rowSel = bindOptions.parts?.row ?? DEFAULT_PARTS.row;
      const contentSel = bindOptions.parts?.content ?? DEFAULT_PARTS.content;
      const actionsSel = bindOptions.parts?.actions ?? DEFAULT_PARTS.actions;
      const keyAttr = bindOptions.keyAttr ?? "data-value";
      const attrs = bindOptions.attrs ?? directAttrs;
      const say = bindOptions.announce ?? ((text: string) => platformAnnounce(text));

      const keyOf = (row: Element): string => row.getAttribute(keyAttr) ?? "";

      const contentOf = (row: Element): HTMLElement | undefined => {
        if (row instanceof HTMLElement && row.matches(contentSel)) {
          return row;
        }
        return row.querySelector<HTMLElement>(contentSel) ?? undefined;
      };

      const traysOf = (row: Element): { start?: Element; end?: Element } => {
        const trays: { start?: Element; end?: Element } = {};
        for (const tray of row.querySelectorAll(actionsSel)) {
          const side = tray.getAttribute("data-side");
          if (side === "start" || side === "end") {
            trays[side] = tray;
          }
        }
        return trays;
      };

      // --- committed projection: data-swipe-open follows state.open -------
      // The view may render the same attribute; both writers read the same
      // signal so they cannot disagree. On the attach path this is the only
      // writer, through the restoring sink.
      //
      // --swipe-rest is the committed offset: the content's transform falls
      // back to it when the per-frame --swipe-x is absent, so an open row
      // stays open across re-renders that replace the content element.
      let projected: { el: Element; side: SwipeSide } | undefined;
      let rested: Element | undefined;
      const stopProject = effect(() => {
        const open = openAtom();
        const row =
          open === null
            ? undefined
            : queryParts(scope, rowSel).find((el) => keyOf(el) === open.key);
        if (
          projected !== undefined &&
          (projected.el !== row || projected.side !== open?.side)
        ) {
          attrs.set(projected.el, "data-swipe-open", undefined);
          projected = undefined;
        }
        if (rested !== undefined && rested !== row) {
          (rested as HTMLElement).style.removeProperty("--swipe-rest");
          rested = undefined;
        }
        if (row !== undefined && open !== null) {
          attrs.set(row, "data-swipe-open", open.side);
          projected = { el: row, side: open.side };
          const tray = traysOf(row)[open.side];
          const width = tray === undefined ? 0 : widthOf(tray);
          (row as HTMLElement).style.setProperty(
            "--swipe-rest",
            `${open.side === "start" ? width : -width}px`,
          );
          rested = row;
        }
      });

      // --- the gesture ----------------------------------------------------
      let gesture: Gesture | null = null;

      const clearGestureDom = (g: Gesture): void => {
        contentOf(g.row)?.style.removeProperty("--swipe-x");
        attrs.set(g.row, "data-swipe-dragging", undefined);
        draftAtom.set(null);
      };

      const removeGestureListeners = (g: Gesture): void => {
        g.doc.removeEventListener("pointermove", onPointerMove, true);
        g.doc.removeEventListener("pointerup", onPointerUp, true);
        g.doc.removeEventListener("pointercancel", onPointerCancel, true);
        g.doc.removeEventListener("keydown", onGestureKey, true);
      };

      const finishGesture = (g: Gesture): void => {
        if (g.phase === "done") {
          return;
        }
        g.phase = "done";
        removeGestureListeners(g);
        try {
          (g.row as HTMLElement).releasePointerCapture?.(g.pointerId);
        } catch {
          // Never captured, or the browser already released it.
        }
        if (gesture === g) {
          gesture = null;
        }
      };

      const activate = (g: Gesture): void => {
        g.phase = "active";
        const trays = traysOf(g.row);
        g.rowWidth = widthOf(g.row);
        g.startWidth = trays.start === undefined ? 0 : widthOf(trays.start);
        g.endWidth = trays.end === undefined ? 0 : widthOf(trays.end);
        // An already-open row continues from its committed offset, so the
        // content does not jump when the finger lands on it.
        const open = openAtom.peek();
        g.baseOffset =
          open?.key === g.key ? (open.side === "start" ? g.startWidth : -g.endWidth) : 0;
        try {
          (g.row as HTMLElement).setPointerCapture?.(g.pointerId);
        } catch {
          // jsdom has no capture; a detached node throws. Both are fine —
          // the document listeners already cover the whole gesture.
        }
        attrs.set(g.row, "data-swipe-dragging", "");
        draftAtom.set({ key: g.key, x: g.baseOffset, full: false });
      };

      const onPointerMove = (event: Event): void => {
        const g = gesture;
        if (g === null || g.phase === "done") {
          return;
        }
        const e = event as PointerEvent;
        if (e.pointerId !== g.pointerId) {
          return;
        }
        const t = readTime(e);
        const dt = t - g.lastT;
        if (dt > 0) {
          g.velocity = (e.clientX - g.lastX) / dt;
        }
        g.lastX = e.clientX;
        g.lastY = e.clientY;
        g.lastT = t;

        const dx = e.clientX - g.startX;
        const dy = e.clientY - g.startY;
        if (g.phase === "pending") {
          if (Math.hypot(dx, dy) < slop) {
            return;
          }
          // Vertical travel past the slop means scroll, not swipe: the
          // gesture ends here and the row never claimed the pointer.
          if (Math.abs(dy) > Math.abs(dx)) {
            finishGesture(g);
            return;
          }
          activate(g);
        }
        if (g.phase !== "active") {
          return;
        }
        g.offset = swipeOffset(g.baseOffset + dx, g.startWidth, g.endWidth);
        contentOf(g.row)?.style.setProperty("--swipe-x", `${g.offset}px`);
        draftAtom.set({
          key: g.key,
          x: g.offset,
          full: swipeIsFull(g.offset, g.rowWidth, options.fullSwipe),
        });
      };

      const commitOpen = (key: string, side: SwipeSide, event: Event): void => {
        setOpen({ key, side });
        say("Swipe actions revealed");
        void event;
      };

      const onPointerUp = (event: Event): void => {
        const g = gesture;
        if (g === null || g.phase === "done") {
          return;
        }
        const e = event as PointerEvent;
        if (e.pointerId !== g.pointerId || e.button !== g.button) {
          return;
        }
        const t = readTime(e);
        const dt = t - g.lastT;
        if (dt > 0) {
          g.velocity = (e.clientX - g.lastX) / dt;
        }
        if (g.phase === "active") {
          const verdict = swipeRelease({
            offset: g.offset,
            velocity: g.velocity,
            rtl: isRtl(g.row),
            startWidth: g.startWidth,
            endWidth: g.endWidth,
            rowWidth: g.rowWidth,
            fullSwipe: options.fullSwipe,
            flickVelocity: options.flickVelocity,
          });
          clearGestureDom(g);
          if (verdict.kind === "open") {
            commitOpen(g.key, verdict.side, e);
          } else if (verdict.kind === "action") {
            const ran = options.onFullSwipe?.(g.key, verdict.side, e) === true;
            if (ran) {
              setOpen(null);
            } else {
              commitOpen(g.key, verdict.side, e);
            }
          } else {
            setOpen(null);
            say("Swipe actions hidden");
          }
        } else {
          // A pending press that never became a swipe was a tap or a scroll:
          // nothing was written, so there is nothing to restore.
          clearGestureDom(g);
        }
        finishGesture(g);
      };

      const onPointerCancel = (event: Event): void => {
        const g = gesture;
        if (g === null || g.phase === "done") {
          return;
        }
        if ((event as PointerEvent).pointerId !== g.pointerId) {
          return;
        }
        clearGestureDom(g);
        finishGesture(g);
      };

      const onGestureKey = (event: Event): void => {
        if ((event as KeyboardEvent).key === "Escape") {
          const g = gesture;
          if (g !== null && g.phase !== "done") {
            clearGestureDom(g);
            finishGesture(g);
          }
        }
      };

      const onPointerDown = (event: Event): void => {
        if (disposed || gesture !== null) {
          return;
        }
        const e = event as PointerEvent;
        if (e.isPrimary === false) {
          return;
        }
        if (e.pointerType === "mouse" && e.button !== 0) {
          return;
        }
        const row = closestPart(e.target, rowSel, scope);
        if (row === undefined) {
          return;
        }
        // A press that starts inside an action tray belongs to the button,
        // not to the row's gesture.
        const target = e.target instanceof Element ? e.target : null;
        const tray = target?.closest(actionsSel) ?? null;
        if (tray !== null && row.contains(tray)) {
          return;
        }
        const key = keyOf(row);
        if (options.disabled?.(key) === true) {
          return;
        }
        gesture = {
          row,
          key,
          pointerId: e.pointerId,
          button: e.button,
          doc: row.ownerDocument,
          startX: e.clientX,
          startY: e.clientY,
          baseOffset: 0,
          startWidth: 0,
          endWidth: 0,
          rowWidth: 0,
          lastX: e.clientX,
          lastY: e.clientY,
          lastT: readTime(e),
          velocity: 0,
          offset: 0,
          phase: "pending",
        };
        const g = gesture;
        g.doc.addEventListener("pointermove", onPointerMove, true);
        g.doc.addEventListener("pointerup", onPointerUp, true);
        g.doc.addEventListener("pointercancel", onPointerCancel, true);
        g.doc.addEventListener("keydown", onGestureKey, true);
      };

      const onKeyDown = (event: Event): void => {
        const e = event as KeyboardEvent;
        if (e.defaultPrevented || e.isComposing) {
          return;
        }
        const row = closestPart(e.target, rowSel, scope);
        if (row === undefined) {
          return;
        }
        const key = keyOf(row);
        if (options.disabled?.(key) === true) {
          return;
        }
        if (e.key === "Escape") {
          if (openAtom.peek() !== null) {
            e.preventDefault();
            setOpen(null);
            say("Swipe actions hidden");
            (row as HTMLElement).focus?.();
          }
          return;
        }
        const side = swipeKeySide(e.key, isRtl(row));
        if (side === null) {
          return;
        }
        // A side with no tray has nothing to reveal; the key is not a swipe.
        if (traysOf(row)[side] === undefined) {
          return;
        }
        e.preventDefault();
        setOpen({ key, side });
        say("Swipe actions revealed");
        // Focus moves into the revealed tray, per the actions pattern.
        const tray = traysOf(row)[side];
        const focusable = tray?.querySelector<HTMLElement>(
          "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
        );
        focusable?.focus();
      };

      scope.addEventListener("pointerdown", onPointerDown, true);
      scope.addEventListener("keydown", onKeyDown);

      return () => {
        if (gesture !== null) {
          clearGestureDom(gesture);
          finishGesture(gesture);
        }
        scope.removeEventListener("pointerdown", onPointerDown, true);
        scope.removeEventListener("keydown", onKeyDown);
        stopProject();
        // Style writes bypass the attr sink, so the sweep is explicit: every
        // row under the scope loses the transient and resting offsets.
        for (const row of queryParts(scope, rowSel)) {
          (row as HTMLElement).style.removeProperty("--swipe-rest");
          contentOf(row)?.style.removeProperty("--swipe-x");
        }
        attrs.restore?.();
      };
    },
    dispose() {
      disposed = true;
      draftAtom.set(null);
    },
  };
}

/**
 * Binds swipe-to-reveal to host markup or a component root without keeping
 * the behaviour object: creates one, binds it, and disposes both on cleanup.
 * For the reusable object use {@link createSwipeActions}.
 */
export function bindSwipeActions(
  root: Element | Document,
  options: SwipeActionsOptions & SwipeBindOptions = {},
): Cleanup {
  const behavior = createSwipeActions(options);
  const cleanup = behavior.bind(root, options);
  return () => {
    cleanup();
    behavior.dispose();
  };
}

/**
 * The attachable shell: the same `createSwipeActions` + `bind` the component
 * path uses, pointed at `data-swipe-*` host markers with restoring writes.
 *
 * Host markup contract:
 *
 *   <li data-swipe-row data-value="m1">
 *     <div data-swipe-actions data-side="start"><button>Archive</button></div>
 *     <div data-swipe-content>…</div>
 *     <div data-swipe-actions data-side="end"><button>Delete</button></div>
 *   </li>
 *
 * Callbacks (`onOpenChange`, `onFullSwipe`, `disabled`) are read live from
 * `context.props`, so `handle.update()` can change them between gestures.
 */
export const attachedSwipeRow: Attachable<SwipeActions["api"]> = attachable({
  create(_props, context: AttachContext) {
    return createSwipeActions({
      onOpenChange: (open) => {
        const fn = context.props.peek().onOpenChange;
        if (typeof fn === "function") {
          (fn as (next: SwipeOpen | null) => void)(open);
        }
      },
      onFullSwipe: (key, side, event) => {
        const fn = context.props.peek().onFullSwipe;
        return typeof fn === "function"
          ? (fn as (k: string, s: SwipeSide, e: Event) => boolean)(key, side, event)
          : false;
      },
      disabled: (key) => {
        const fn = context.props.peek().disabled;
        return typeof fn === "function" ? (fn as (k: string) => boolean)(key) : false;
      },
    });
  },
  bind(root, swipe, context) {
    return swipe.bind(root, {
      parts: {
        row: "[data-swipe-row]",
        content: "[data-swipe-content]",
        actions: "[data-swipe-actions]",
      },
      attrs: restoringAttrs(),
      announce: (text) => context.announce(text),
    });
  },
  api(_root, swipe) {
    return swipe.api;
  },
});
