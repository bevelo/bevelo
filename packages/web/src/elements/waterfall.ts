// <bevelo-waterfall> — strict custom element: a masonry layout that places items
// into the shortest column. Each light-DOM child element is the content of the
// item at its position in `items`.
//
// <bevelo-waterfall-trace> — a trace waterfall: the element is a treegrid and
// the host writes its rows as light-DOM children marked with the same
// `data-slot` names the other adapters render (`waterfall-row` with a
// `data-value`, `waterfall-row-header`, `waterfall-cell`, `waterfall-bar`,
// `waterfall-indicator`, `waterfall-header-row`, `waterfall-column-header`,
// `waterfall-axis`, `waterfall-tick` and `waterfall-mark` with a `data-time`).
// The element gives each its role, its ARIA state and its place on the time
// axis, keeps the expanded and selected spans, and reports them as
// `bevelo-expanded-change` and `bevelo-change`. A `<template>` inside the axis
// is stamped once per tick, the element's form of a tick render function.
//
// @stable — follows semver.

import { waterfallPrimitive } from "@bevelo/core/primitives/waterfall";
import type { PrimitiveWaterfallApi } from "@bevelo/core/primitives/waterfall";
import {
  toggleWaterfallTraceExpanded,
  waterfallTraceBarStyle,
  waterfallTraceBranches,
  waterfallTraceIndex,
  waterfallTraceOffset,
  waterfallTraceRange,
  waterfallTraceTicks,
} from "@bevelo/core";
import type { WaterfallData } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { elementBase, hasElementRegistry, registerElement, reportEvent } from "../runtime/index";
import type { StrictTreeChild } from "../strict/element";

export const UiWaterfallElement = defineStrictElement(waterfallPrimitive, {
  tag: "bevelo-waterfall",
  events: {
    onVisibleChange: "bevelo-visible-change",
  },
  compose: ({ part, slot, instance }) => {
    const placements = (instance.api as { placements(): readonly { id: string }[] }).placements();
    const contents = slot.filter((node) => node.nodeType === 1);
    const items: StrictTreeChild[] = placements.map((placement, index) => {
      const content = contents[index];
      return part("item", content === undefined ? [] : [content], { key: placement.id }, { index });
    });
    return [part("root", [...items, part("spacer")])];
  },
});

/** The trace element's api: the placement channel (empty on a trace), plus expanding every branch or none. */
export type WaterfallApi = PrimitiveWaterfallApi & {
  expandAll(): void;
  collapseAll(): void;
};

/** The events `<bevelo-waterfall-trace>` dispatches, with their details. */
export interface WaterfallTraceEventMap extends HTMLElementEventMap {
  /** The expanded span values after an indicator press or an api call. */
  "bevelo-expanded-change": CustomEvent<string[]>;
  /** The span a row press selected. */
  "bevelo-change": CustomEvent<string>;
}

const ROLES: Readonly<Record<string, string>> = {
  "waterfall-header-row": "row",
  "waterfall-column-header": "columnheader",
  "waterfall-row": "row",
  "waterfall-row-header": "rowheader",
  "waterfall-cell": "cell",
};

const GENERATED = "data-waterfall-tick-generated";

function own(root: HTMLElement, slot: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)];
}

function rowValueOf(element: Element): string {
  return element.closest('[data-slot="waterfall-row"]')?.getAttribute("data-value") ?? "";
}

function timeOf(element: Element): number | undefined {
  const raw = element.getAttribute("data-time");
  if (raw === null || raw === "") return undefined;
  const time = Number(raw);
  return Number.isFinite(time) ? time : undefined;
}

export interface UiWaterfallTraceElement {
  addEventListener<Name extends keyof WaterfallTraceEventMap>(
    type: Name,
    listener: (this: UiWaterfallTraceElement, event: WaterfallTraceEventMap[Name]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
}

export class UiWaterfallTraceElement extends elementBase() {
  static readonly tag = "bevelo-waterfall-trace";
  static get observedAttributes(): readonly string[] {
    return ["label", "value"];
  }

  #items: WaterfallData = [];
  #range: readonly [number, number] | undefined;
  #expanded: readonly string[] = [];
  #value: string | null = null;
  #observer: MutationObserver | undefined;
  readonly #wired = new WeakSet<Element>();

  /** The trace's spans; nested spans are each span's `children`. */
  get items(): WaterfallData {
    return this.#items;
  }
  set items(next: WaterfallData | undefined) {
    this.#items = next ?? [];
    this.#apply();
  }

  /** The visible time window `[start, end]`; `[0, latest end]` when unset. */
  get range(): readonly [number, number] | undefined {
    return this.#range;
  }
  set range(next: readonly [number, number] | undefined) {
    this.#range = next;
    this.#apply();
  }

  /** The expanded span values. */
  get expanded(): readonly string[] {
    return this.#expanded;
  }
  set expanded(next: readonly string[] | undefined) {
    this.#expanded = next ?? [];
    this.#apply();
  }

  /** The selected span value; reflected as the `value` attribute. */
  get value(): string | null {
    return this.#value;
  }
  set value(next: string | null | undefined) {
    this.#value = next ?? null;
    this.#apply();
  }

  /** The treegrid's accessible name; reflected as the `label` attribute. */
  get label(): string {
    return this.getAttribute("label") ?? "";
  }
  set label(next: string) {
    this.setAttribute("label", next);
  }

  /** The api: placement methods that are empty on a trace, `expandAll` and `collapseAll`. */
  get api(): WaterfallApi {
    return {
      attach: () => {},
      visibleIds: () => [],
      placements: () => [],
      sync: () => {},
      onScroll: () => {},
      expandAll: () => this.#setExpanded(waterfallTraceBranches(this.#items)),
      collapseAll: () => this.#setExpanded([]),
    };
  }

  attributeChangedCallback(name: string, _old: string | null, next: string | null): void {
    if (name === "value") this.#value = next;
    this.#apply();
  }

  connectedCallback(): void {
    this.#observer ??= new MutationObserver(() => this.#apply());
    this.#apply();
  }

  disconnectedCallback(): void {
    this.#observer?.disconnect();
  }

  #setExpanded(next: string[]): void {
    this.#expanded = next;
    this.#apply();
    reportEvent(this, "bevelo-expanded-change", [next]);
  }

  #select(value: string): void {
    this.#value = value;
    this.#apply();
    reportEvent(this, "bevelo-change", [value]);
  }

  /** Writes every part's role, state and placement; the observer is paused so the writes do not re-run it. */
  #apply(): void {
    if (!this.isConnected) return;
    this.#observer?.disconnect();
    const spans = waterfallTraceIndex(this.#items);
    const range = waterfallTraceRange(spans.values(), this.#range);
    const expanded = new Set(this.#expanded);

    this.setAttribute("role", "treegrid");
    this.setAttribute("data-slot", "waterfall");
    if (this.label) this.setAttribute("aria-label", this.label);
    else this.removeAttribute("aria-label");

    for (const [slot, role] of Object.entries(ROLES)) {
      for (const element of own(this, slot)) element.setAttribute("role", role);
    }

    for (const row of own(this, "waterfall-row")) {
      const value = row.getAttribute("data-value") ?? "";
      const selected = Boolean(value && this.#value === value);
      row.toggleAttribute("data-selected", selected);
      if (selected) row.setAttribute("aria-selected", "true");
      else row.removeAttribute("aria-selected");
      if (!this.#wired.has(row)) {
        this.#wired.add(row);
        row.addEventListener("click", () => {
          const current = row.getAttribute("data-value") ?? "";
          if (current) this.#select(current);
        });
      }
    }

    for (const indicator of own(this, "waterfall-indicator")) {
      const value = rowValueOf(indicator);
      const open = Boolean(value && expanded.has(value));
      indicator.toggleAttribute("data-expanded", open);
      indicator.setAttribute("aria-expanded", open ? "true" : "false");
      if (indicator instanceof HTMLButtonElement && !indicator.hasAttribute("type")) indicator.type = "button";
      if (!this.#wired.has(indicator)) {
        this.#wired.add(indicator);
        indicator.addEventListener("click", (event) => {
          event.stopPropagation();
          const current = rowValueOf(indicator);
          if (current) this.#setExpanded(toggleWaterfallTraceExpanded(this.#expanded, current));
        });
      }
    }

    for (const bar of own(this, "waterfall-bar")) {
      const style = waterfallTraceBarStyle(spans.get(rowValueOf(bar)), range);
      bar.style.setProperty("--waterfall-start", style["--waterfall-start"]);
      bar.style.setProperty("--waterfall-size", style["--waterfall-size"]);
    }

    for (const axis of own(this, "waterfall-axis")) {
      const template = axis.querySelector(":scope > template");
      for (const stamped of axis.querySelectorAll(`:scope > [${GENERATED}]`)) stamped.remove();
      if (template instanceof HTMLTemplateElement) {
        const maxTicks = Number(axis.getAttribute("data-max-ticks") ?? "") || undefined;
        for (const tick of waterfallTraceTicks(range, maxTicks)) {
          const fragment = template.content.cloneNode(true) as DocumentFragment;
          for (const element of fragment.children) element.setAttribute(GENERATED, "");
          const target = fragment.querySelector('[data-slot="waterfall-tick"]') ?? fragment.firstElementChild;
          if (target !== null) {
            target.setAttribute("data-slot", "waterfall-tick");
            target.setAttribute("data-time", String(tick.time));
            if (target.textContent === "") target.textContent = tick.label;
          }
          axis.append(fragment);
        }
      }
    }

    for (const [slot, property] of [["waterfall-tick", "--waterfall-tick"], ["waterfall-mark", "--waterfall-mark"]] as const) {
      for (const element of own(this, slot)) {
        const time = timeOf(element);
        if (time === undefined) continue;
        const offset = `${waterfallTraceOffset(time, range)}%`;
        element.style.setProperty(property, offset);
        element.style.left = offset;
      }
    }

    this.#observer?.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-value", "data-time", "data-slot", "data-max-ticks"],
    });
  }
}

if (hasElementRegistry()) {
  registerElement(UiWaterfallTraceElement.tag, UiWaterfallTraceElement);
}

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-waterfall": InstanceType<typeof UiWaterfallElement>;
    "bevelo-waterfall-trace": UiWaterfallTraceElement;
  }
}
