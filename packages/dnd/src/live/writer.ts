// The only writer: sibling shifts, the preview translate, hidden move sources and the
// data-drag-* flags. Where shifts and hiding land is the channel's call: inline `transform`
// and `visibility` (the default), or CSS custom properties a stylesheet consumes, so the
// engine never touches a style the framework renders. Either way `reset` puts every element
// back exactly as it was found.

import type { Point, Rect } from "@bevelo/runtime";
import { isDragged, shiftOf } from "../pure/state";
import type { DragState } from "../pure/state";

/** The attributes the writer sets; `reset` removes them from every element it flagged. */
const FLAGS = ["data-dragging", "data-drop-target", "data-drop-edge", "data-drag-over", "data-drag-operation"] as const;

/** A translate as a transform string. */
export function translate(by: Point): string {
  return "translate3d(" + by.x + "px, " + by.y + "px, 0)";
}

/** Where the engine's paint goes. One channel per coordinator; `reset` restores what it wrote. */
export interface DragChannel {
  /** Translates `el` by `by`; null puts it back. */
  move(el: HTMLElement, by: Point | null): void;
  /** Hides a move's source while it travels, or shows it again. */
  hide(el: HTMLElement, hidden: boolean): void;
  /** A settle's inverse transform, from the top-left corner. A channel that leaves it to the animation omits it. */
  readonly inverse?: (el: HTMLElement, transform: string) => void;
  /**
   * The offset `el` is painted at right now, when a stylesheet animates the translate this
   * channel feeds and the paint lags what was written; undefined when it is what was written.
   */
  readonly painted?: (el: Element) => Point | undefined;
  reset(): void;
}

/** Builds a coordinator's channel: `styleChannel` (the default) or `varsChannel`. */
export type DragChannelFactory = () => DragChannel;

type Prop = "transform" | "transformOrigin" | "visibility";

/**
 * Inline `transform` and `visibility`, each element's own value remembered at the first write
 * and restored by `reset`. The default.
 */
export const styleChannel: DragChannelFactory = () => {
  const originals = new Map<HTMLElement, Record<Prop, string>>();
  const put = (el: HTMLElement, prop: Prop, value: string | null): void => {
    let own = originals.get(el);
    if (own === undefined) {
      if (value === null) return;
      own = { transform: el.style.transform, transformOrigin: el.style.transformOrigin, visibility: el.style.visibility };
      originals.set(el, own);
    }
    const next = value ?? own[prop];
    if (el.style[prop] !== next) el.style[prop] = next;
  };
  return {
    move: (el, by) => put(el, "transform", by && translate(by)),
    hide: (el, hidden) => put(el, "visibility", hidden ? "hidden" : null),
    inverse(el, transform) {
      put(el, "transformOrigin", "0 0");
      put(el, "transform", transform);
    },
    reset() {
      for (const [el, own] of originals) Object.assign(el.style, own);
      originals.clear();
    },
  };
};

/** The custom properties `varsChannel` writes. */
export const DRAG_X = "--bevelo-drag-x";
export const DRAG_Y = "--bevelo-drag-y";
/** The attribute `varsChannel` sets on a hidden move source. */
export const DRAG_HIDDEN = "data-drag-hidden";

/**
 * The engine's own channel: `--bevelo-drag-x` and `--bevelo-drag-y` (px) for every translate,
 * and `data-drag-hidden` on a hidden move source. It never writes `transform` or `visibility`,
 * so a part whose `style` a framework renders keeps it; the stylesheet consumes the channel:
 *
 * ```css
 * @property --bevelo-drag-x { syntax: "<length>"; inherits: false; initial-value: 0px; }
 * @property --bevelo-drag-y { syntax: "<length>"; inherits: false; initial-value: 0px; }
 * [data-part] { translate: var(--bevelo-drag-x) var(--bevelo-drag-y); }
 * [data-drag-hidden] { visibility: hidden; }
 * ```
 *
 * A settle paints no inverse: `animateSettle` animates `transform` with the Web Animations
 * API, which writes no inline style, and `springSettle` springs these same properties.
 */
export const varsChannel: DragChannelFactory = () => {
  const touched = new Set<HTMLElement>();
  const moved = new Set<HTMLElement>();
  const clear = (el: HTMLElement): void => {
    el.style.removeProperty(DRAG_X);
    el.style.removeProperty(DRAG_Y);
  };
  return {
    move(el, by) {
      if (by === null) {
        if (!moved.has(el)) return;
        moved.delete(el);
        return clear(el);
      }
      moved.add(el);
      touched.add(el);
      el.style.setProperty(DRAG_X, by.x + "px");
      el.style.setProperty(DRAG_Y, by.y + "px");
    },
    hide(el, hidden) {
      if (hidden) touched.add(el);
      el.toggleAttribute(DRAG_HIDDEN, hidden);
    },
    // A stylesheet may transition the `translate` these variables feed (the sortable parts
    // glide their gaps); while it runs, the painted offset is the computed translate.
    painted(el) {
      if (typeof el.getAnimations !== "function" || el.getAnimations().length === 0) return undefined;
      const value = el.ownerDocument.defaultView?.getComputedStyle(el).translate ?? "";
      if (value === "" || value === "none") return { x: 0, y: 0 };
      const [x = "0", y = "0"] = value.split(" ");
      return { x: Number.parseFloat(x) || 0, y: Number.parseFloat(y) || 0 };
    },
    reset() {
      for (const el of touched) {
        clear(el);
        el.removeAttribute(DRAG_HIDDEN);
      }
      moved.clear();
      touched.clear();
    },
  };
};

export interface Writer {
  /**
   * Write pass for a dragging state. `full` re-derives every item's shift and flags;
   * otherwise only the preview moves.
   */
  drag(
    state: DragState,
    items: ReadonlyMap<string, { readonly el: HTMLElement }>,
    zones: ReadonlyMap<string, HTMLElement>,
    preview: { readonly el: HTMLElement; readonly at: Point } | null,
    full: boolean,
  ): void;
  readonly channel: DragChannel;
  /**
   * Read pass: `el`'s layout rect in the viewport, its painted rect minus the translate this
   * writer gave it, or minus the channel's `painted` offset while a transition carries it.
   */
  rect(el: Element): Rect;
  /** Restores every element this writer touched and clears its flags. */
  reset(): void;
}

export function createWriter(base: DragChannel): Writer {
  const flagged = new Set<HTMLElement>();
  const offsets = new Map<Element, Point>();
  let markedEl: HTMLElement | null = null;
  const channel: DragChannel = {
    ...base,
    move(el, by) {
      if (by === null) offsets.delete(el);
      else offsets.set(el, by);
      base.move(el, by);
    },
  };

  function flag(el: HTMLElement, name: (typeof FLAGS)[number], value: string | null): void {
    if (value === null) {
      el.removeAttribute(name);
    } else if (el.getAttribute(name) !== value) {
      el.setAttribute(name, value);
      flagged.add(el);
    }
  }

  function markTarget(nextEl: HTMLElement | null, edge: string | null): void {
    if (markedEl !== nextEl) {
      if (markedEl !== null) {
        flag(markedEl, "data-drop-target", null);
        flag(markedEl, "data-drop-edge", null);
      }
      markedEl = nextEl;
      if (markedEl !== null) flag(markedEl, "data-drop-target", "");
    }
    if (markedEl !== null) flag(markedEl, "data-drop-edge", edge);
  }

  return {
    channel,
    drag(state, items, zones, preview, full) {
      if (state.phase !== "dragging") return;
      const { target } = state;
      const key = target?.kind === "item" ? target.key : (target?.facts?.key ?? null);
      const edge = target?.kind === "gap" ? (target.facts?.edge ?? null) : null;
      if (full) {
        const { operation } = state;
        for (const [itemKey, { el }] of items) {
          const carried = isDragged(state, itemKey);
          if (el !== preview?.el) {
            const shift = shiftOf(state, itemKey);
            channel.move(el, shift.x === 0 && shift.y === 0 ? null : shift);
            channel.hide(el, carried && operation !== "copy");
          }
          flag(el, "data-dragging", carried ? "" : null);
        }
        for (const [id, el] of zones) {
          const over = state.hit?.zoneId === id;
          flag(el, "data-drag-over", over ? "" : null);
          flag(el, "data-drag-operation", over ? state.operation : null);
        }
      }
      markTarget(key === null ? null : (items.get(key)?.el ?? null), edge);
      if (preview !== null) channel.move(preview.el, preview.at);
    },
    rect(el) {
      const { x, y, width, height } = el.getBoundingClientRect();
      const by = base.painted?.(el) ?? offsets.get(el);
      return by === undefined ? { x, y, width, height } : { x: x - by.x, y: y - by.y, width, height };
    },
    reset() {
      markedEl = null;
      offsets.clear();
      channel.reset();
      for (const el of flagged) for (const name of FLAGS) el.removeAttribute(name);
      flagged.clear();
    },
  };
}
