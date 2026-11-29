// DOM binding for the waterfall chart's roving rows. The primitive owns the
// tree/selection decisions; this object owns row discovery, tab stops and focus.
//
// @stable — follows semver.

import { createRovingFocus } from "./roving";
import type { RovingFocus } from "./roving";

export interface WaterfallChartRoving {
  attach(element: unknown): void;
  sync(): void;
  focus(id: string): void;
  focusedRowId(): string | undefined;
  destroy(): void;
}

/** Creates the DOM half of the waterfall chart's roving-focus contract. */
export function createWaterfallChartRoving(): WaterfallChartRoving {
  let root: HTMLElement | undefined;
  let engine: RovingFocus | undefined;

  const rowElements = (): HTMLElement[] =>
    root === undefined
      ? []
      : [...root.querySelectorAll<HTMLElement>('[data-slot="waterfall-row"]')];

  const rowElement = (id: string): HTMLElement | undefined =>
    rowElements().find((element) => element.getAttribute("data-id") === id);

  const sync = (): void => {
    if (root === undefined) return;
    if (engine === undefined) {
      engine = createRovingFocus(root, {
        orientation: "vertical",
        itemSelector: '[data-slot="waterfall-row"]',
      });
      return;
    }
    engine.refresh();
  };

  return {
    attach(element) {
      const next = element instanceof HTMLElement ? element : undefined;
      if (next === root) return;
      if (next === undefined) {
        engine?.destroy();
        engine = undefined;
        root = undefined;
        return;
      }
      root = next;
      sync();
    },
    sync,
    focus(id) {
      rowElement(id)?.focus();
    },
    focusedRowId() {
      const active = document.activeElement;
      if (root === undefined || !(active instanceof Element) || !root.contains(active)) {
        return undefined;
      }
      const row = active.closest('[data-slot="waterfall-row"]');
      return row?.getAttribute("data-id") ?? undefined;
    },
    destroy() {
      engine?.destroy();
      engine = undefined;
      root = undefined;
    },
  };
}
