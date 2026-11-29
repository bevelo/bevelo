// An item: one row of a list, with a leading, a content and a trailing region.
//
// The row is deliberately presentational. It has no role and no ARIA state,
// because the role belongs to whatever owns the list: a row that announced
// itself as an option inside a listbox, or as a listitem inside a menu, would be
// announced twice by the component that already said it. `selected` and
// `disabled` are facts for the stylesheet, and the control the host puts in the
// trailing region owns the interaction.
//
// The view-based component (components/item.ts) also owns a swipe gesture. Its
// behaviour lives in `interactions/swipe` and needs one thing a headless kernel
// cannot own: an element to bind to. So the primitive keeps the behaviour object
// and publishes `bindSwipe(scope)`, which is the call the adapter makes on the
// row it rendered; the behaviour itself, its parts selectors and its committed /
// transient attribute writes are unchanged, so a row's DOM after a swipe is
// exactly what the view-based component produced.
//
// Which regions exist is state, because the legacy markup is conditional:
//
//   leading   only when the host gave content for it
//   content   always (the title and description live inside it)
//   title     only when the host gave text
//   trailing  when there is a meta line or host content for it
//   meta      only when the host gave text
//   swipe     row/frame/trays only when a swipe action list is non-empty
//
// The presence flags are read from the option values but never forwarded: a
// host's React node or description list is the wrapper's content to place.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import type { PartAddress } from "../primitive";
import type { SwipeSide } from "../foundation/direct-manipulation/swipe";

// The variant list is private on purpose: `ITEM_VARIANTS` is already a public
// name of the view-based component, and two same-named exports from one barrel
// would collide while both modules exist.
const ITEM_VARIANTS = ["default", "outline", "muted"] as const;

export type PrimitiveItemVariant = (typeof ITEM_VARIANTS)[number];

export type PrimitiveItemSize = "sm" | "md";

export type PrimitiveItemOptions = {
  /** The row's first line. */
  title?: string;
  /** Its second line. */
  description?: string;
  /** A hint before the trailing region (a timestamp, a count). */
  meta?: string;
  /** A leading region, as host content. Only its presence is read. */
  leading?: unknown;
  /** A trailing region, as host content. Only its presence is read. */
  trailing?: unknown;
  size?: PrimitiveItemSize;
  variant?: PrimitiveItemVariant;
  selected?: boolean;
  disabled?: boolean;
  /** Buttons revealed by swiping toward the reading-start edge. */
  actionsStart?: unknown;
  /** Buttons revealed by swiping toward the reading-end edge. */
  actionsEnd?: unknown;
};

export type PrimitiveItemState = {
  title: string;
  description: string;
  meta: string;
  size: PrimitiveItemSize;
  variant: PrimitiveItemVariant;
  selected: boolean;
  disabled: boolean;
  hasLeading: boolean;
  hasTrailing: boolean;
  hasStart: boolean;
  hasEnd: boolean;
  /** Either tray is non-empty, so the row is a swipe row. */
  hasActions: boolean;
};

export type PrimitiveItemApi = Record<string, never>;

/** Whether the host gave content for a node-valued option. */
function given(value: unknown): boolean {
  if (value === null || value === undefined || value === false) {
    return false;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === "string") {
    return value !== "";
  }
  return true;
}

function stateOf(options: PrimitiveItemOptions): PrimitiveItemState {
  const hasStart = given(options.actionsStart);
  const hasEnd = given(options.actionsEnd);
  return {
    title: options.title ?? "",
    description: options.description ?? "",
    meta: options.meta ?? "",
    size: options.size === "sm" ? "sm" : "md",
    variant:
      options.variant === "outline" || options.variant === "muted"
        ? options.variant
        : "default",
    selected: options.selected === true,
    disabled: options.disabled === true,
    hasLeading: given(options.leading),
    hasTrailing: given(options.trailing),
    hasStart,
    hasEnd,
    hasActions: hasStart || hasEnd,
  };
}

/**
 * Which reading edge a repeated `swipe-actions` part is.
 *
 * The wrapper names the edges with `scope`; `index` is accepted because a
 * composition host places the parts in source order, and the legacy markup
 * rendered the start tray first.
 */
function sideOf(address: PartAddress): SwipeSide | undefined {
  if (address.scope === "start" || address.scope === "end") {
    return address.scope;
  }
  if (address.index === 0) {
    return "start";
  }
  if (address.index === 1) {
    return "end";
  }
  return undefined;
}

export const itemPrimitive = definePrimitive<
  PrimitiveItemOptions,
  PrimitiveItemState,
  PrimitiveItemApi
>({
  name: "item",
  defaults: {
    title: "",
    description: "",
    meta: "",
    size: "md",
    variant: "default",
    selected: false,
    disabled: false,
  },
  options: {
    title: "string",
    description: "string",
    meta: "string",
    leading: "value",
    trailing: "value",
    size: "string",
    variant: "string",
    selected: "boolean",
    disabled: "boolean",
    actionsStart: "value",
    actionsEnd: "value",
  },
  state: (options) => stateOf(options),
  // Every field is a fold of the options, so a change to any of them has to
  // reach the state the markup is built from.
  sync: (options) => stateOf(options),
  // The swipe gesture is the adapter's: it owns the row element, so it owns
  // the binding. The primitive is the row's markup and facts; a host driving
  // the tray without a gesture uses the behaviour's own api in the adapter.
  api: () => ({}),
  slots: (_state, _options) => {
    const rootState = (current: PrimitiveItemState): Record<string, unknown> => ({
      title: current.title,
      description: current.description,
      meta: current.meta,
      size: current.size,
      variant: current.variant,
      selected: current.selected,
      disabled: current.disabled,
      hasActions: current.hasActions,
      hasStart: current.hasStart,
      hasEnd: current.hasEnd,
    });

    const rootAttrs = (current: PrimitiveItemState): Record<string, AttrValue> => ({
      "data-slot": "item",
      // The structure marker the stylesheet and the gesture both key on.
      "data-swipe": current.hasActions ? "" : undefined,
      "data-size": current.size,
      "data-variant": current.variant,
      "data-selected": current.selected ? "" : undefined,
      "data-disabled": current.disabled ? "" : undefined,
    });

    return {
      root: {
        tag: "div",
        state: rootState,
        attrs: rootAttrs,
      },
      leading: {
        tag: "div",
        when: (current) => current.hasLeading,
        state: rootState,
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "item-leading",
          "data-part": "leading",
        }),
      },
      content: {
        tag: "div",
        state: rootState,
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "item-content",
          "data-part": "content",
        }),
      },
      title: {
        tag: "div",
        when: (current) => current.title !== "",
        state: (current) => ({ title: current.title }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "item-title",
          "data-part": "title",
        }),
      },
      description: {
        tag: "div",
        when: (current) => current.description !== "",
        state: (current) => ({ description: current.description }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "item-description",
          "data-part": "description",
        }),
      },
      trailing: {
        tag: "div",
        when: (current) => current.meta !== "" || current.hasTrailing,
        state: rootState,
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "item-trailing",
          "data-part": "trailing",
        }),
      },
      meta: {
        tag: "span",
        when: (current) => current.meta !== "",
        state: (current) => ({ meta: current.meta }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "item-meta",
          "data-part": "meta",
        }),
      },
      "swipe-row": {
        tag: "div",
        when: (current) => current.hasActions,
        state: rootState,
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "swipe-row",
          "data-slot": "item-swipe",
        }),
      },
      "swipe-actions": {
        tag: "div",
        when: (current: PrimitiveItemState, _options, address) => {
          if (!current.hasActions) {
            return false;
          }
          const side = sideOf(address);
          if (side === "start") {
            return current.hasStart;
          }
          if (side === "end") {
            return current.hasEnd;
          }
          return true;
        },
        state: (current, _options, address) => ({
          side: sideOf(address) ?? "end",
          hasStart: current.hasStart,
          hasEnd: current.hasEnd,
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> => ({
          "data-part": "swipe-actions",
          "data-side": sideOf(address),
          "data-slot": "item-actions",
        }),
      },
      "swipe-content": {
        tag: "div",
        when: (current) => current.hasActions,
        state: rootState,
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "swipe-content",
          "data-slot": "item-frame",
        }),
      },
    };
  },
});
