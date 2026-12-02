// The only style writer: sibling shift transforms, the preview translate, `visibility`
// on move sources, and the data-drag-* flags. Every value it writes is remembered with
// the element's own value, so `reset` puts each element back exactly as it was found.

import type { Point } from "@bevelo/runtime";
import { isDragged, shiftOf } from "../pure/state";
import type { DragState } from "../pure/state";

type Prop = "transform" | "visibility";

/** A translate as a transform string. */
export function translate(by: Point): string {
  return "translate3d(" + by.x + "px, " + by.y + "px, 0)";
}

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
  /** Writes `value` (null: the element's own value) to one property. */
  put(el: HTMLElement, prop: Prop, value: string | null): void;
  /** Restores every element this writer touched and clears its flags. */
  reset(): void;
}

export function createWriter(): Writer {
  const originals = new Map<HTMLElement, Record<Prop, string>>();
  const flagged = new Map<HTMLElement, string[]>();

  function put(el: HTMLElement, prop: Prop, value: string | null): void {
    let own = originals.get(el);
    if (own === undefined) {
      if (value === null) return;
      own = { transform: el.style.transform, visibility: el.style.visibility };
      originals.set(el, own);
    }
    const next = value ?? own[prop];
    if (el.style[prop] !== next) el.style[prop] = next;
  }

  function flag(el: HTMLElement, name: string, value: string | null): void {
    if (value === null) {
      if (!el.hasAttribute(name)) return;
      el.removeAttribute(name);
      return;
    }
    if (el.getAttribute(name) === value) return;
    el.setAttribute(name, value);
    const names = flagged.get(el) ?? [];
    if (!names.includes(name)) names.push(name);
    flagged.set(el, names);
  }

  return {
    put,
    drag(state, items, zones, preview, full) {
      if (state.phase !== "dragging") return;
      if (full) {
        const { operation, target } = state;
        const marked = target?.kind === "item" ? target.key : null;
        for (const [key, { el }] of items) {
          const carried = isDragged(state, key);
          if (el !== preview?.el) {
            const shift = shiftOf(state, key);
            put(el, "transform", shift.x === 0 && shift.y === 0 ? null : translate(shift));
            put(el, "visibility", carried && operation !== "copy" ? "hidden" : null);
          }
          flag(el, "data-dragging", carried ? "" : null);
          flag(el, "data-drop-target", key === marked ? "" : null);
        }
        for (const [id, el] of zones) {
          const over = state.hit?.zoneId === id;
          flag(el, "data-drag-over", over ? "" : null);
          flag(el, "data-drag-operation", over ? state.operation : null);
        }
      }
      if (preview !== null) put(preview.el, "transform", translate(preview.at));
    },
    reset() {
      for (const [el, own] of originals) {
        el.style.transform = own.transform;
        el.style.visibility = own.visibility;
      }
      originals.clear();
      for (const [el, names] of flagged) for (const name of names) el.removeAttribute(name);
      flagged.clear();
    },
  };
}
