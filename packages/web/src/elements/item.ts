// <bevelo-item> — strict custom element: a list row with leading content, title,
// description, meta and trailing content. Light-DOM children join the content
// column; `slot="leading"`, `slot="trailing"`, `slot="actions-start"` and
// `slot="actions-end"` children (or the matching properties) fill those
// regions. With swipe actions the row slides to reveal them, and a full swipe
// reports `bevelo-full-swipe` with `[key, side]`; `preventDefault()` on it says
// the action ran and closes the row. The `api` property is the swipe api.
//
// @stable — follows semver.

import { itemPrimitive } from "@bevelo/core/primitives/item";
import { createSwipeActions } from "@bevelo/core/interactions";
import type { SwipeActions } from "@bevelo/core/interactions";
import { asChildren, defineStrictElement } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

interface SwipeBinding {
  readonly row: Element;
  readonly unbind: () => void;
}

const swipes = new WeakMap<HTMLElement, { actions: ReturnType<typeof createSwipeActions>; bound?: SwipeBinding | undefined }>();

export const UiItemElement = defineStrictElement(itemPrimitive, {
  tag: "bevelo-item",
  events: {},
  slots: { leading: "leading", trailing: "trailing", actionsStart: "actions-start", actionsEnd: "actions-end" },
  compose: ({ part, slot, instance, options }) => {
    const text = (value: unknown): StrictTreeChild[] => (typeof value === "string" && value !== "" ? [value] : []);
    const content = part("content", [
      { tag: "div", key: "slot", attrs: { "data-slot": "content" }, children: [...slot] },
      part("title", text(options.title)),
      part("description", text(options.description)),
    ]);
    const leading = part("leading", asChildren(options.leading));
    const trailing = part("trailing", [part("meta", text(options.meta)), ...asChildren(options.trailing)]);
    if ((instance.get() as { hasActions?: boolean }).hasActions !== true) {
      return [part("root", [leading, content, trailing])];
    }
    const row = part("swipe-row", [
      part("swipe-actions", asChildren(options.actionsStart), { key: "actions-start" }, { scope: "start" }),
      part("swipe-content", [leading, content, trailing]),
      part("swipe-actions", asChildren(options.actionsEnd), { key: "actions-end" }, { scope: "end" }),
    ]);
    return [part("root", [row])];
  },
  // The item primitive has no api of its own: the swipe behaviour is the
  // element's, so the api reads the row's swipe verbs while it is connected.
  extendApi: (base, host): ItemApi => {
    const swipe = (): ItemApi | undefined => swipes.get(host)?.actions.api;
    return {
      ...(base as object),
      open: (key, side) => swipe()?.open(key, side),
      close: () => swipe()?.close(),
      toggle: (key, side) => swipe()?.toggle(key, side),
      current: () => swipe()?.current() ?? null,
    };
  },
  afterRender: (host, instance) => {
    const entry = swipes.get(host);
    if (entry === undefined) return;
    const row = (instance.get() as { hasActions?: boolean }).hasActions === true ? host.firstElementChild : null;
    if (entry.bound?.row === row) return;
    entry.bound?.unbind();
    entry.bound = row === null ? undefined : { row, unbind: entry.actions.bind(row) };
  },
  bind: (host, instance) => {
    const actions = createSwipeActions({
      // Cancelable, unlike the element's other reports: a listener that ran the
      // action calls `preventDefault()`, and the row closes instead of staying open.
      onFullSwipe: (key, side) =>
        !host.dispatchEvent(
          new CustomEvent("bevelo-full-swipe", {
            detail: [key, side],
            bubbles: false,
            cancelable: true,
            composed: true,
          }),
        ),
      disabled: () => (instance.options() as { disabled?: boolean }).disabled === true,
    });
    swipes.set(host, { actions });
    (host as unknown as { renderNow(): void }).renderNow();
    return () => {
      swipes.get(host)?.bound?.unbind();
      actions.dispose();
      swipes.delete(host);
    };
  },
});

/** The element's `api`: the row's swipe verbs (`open`, `close`, `toggle`, `current`). */
export type ItemApi = SwipeActions["api"];

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-item": InstanceType<typeof UiItemElement>;
  }
}
