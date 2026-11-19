// An item: one row of a list, with a leading, a content and a trailing region.
//
// The row is deliberately presentational. It has no role and no ARIA state,
// because the role belongs to whatever owns the list: a row that announced itself
// as an option inside a listbox, or as a listitem inside a menu, would be
// announced twice by the component that already said it. The rejected alternative
// was to make item an option-shaped control: every list that uses it needs a
// different role, and only the list knows which.
//
// selected and disabled are therefore facts for the stylesheet, and the control
// the host puts in the trailing region owns the interaction.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { contentSlot, defineComponent, prop, propSlot } from "../component";
import type { Slots } from "../component";
import { effect } from "../signal";
import type { Cleanup } from "../signal";
import type { Child, Description } from "../render";
import { createSwipeActions } from "../interactions";
import type { SwipeSide } from "../interactions";

export const ITEM_VARIANTS = ["default", "outline", "muted"] as const;

export type ItemVariant = (typeof ITEM_VARIANTS)[number];

export const item = defineComponent({
  name: "item",
  props: {
    /** The row's first line. */
    title: prop.text(""),
    /** Its second line. */
    description: prop.text(""),
    /** A hint before the trailing region (a timestamp, a count). */
    meta: prop.text(""),
    leading: prop.list<Child>([]),
    trailing: prop.list<Child>([]),
    children: prop.list<Child>([]),
    size: prop.choice(["sm", "md"] as const, "md"),
    variant: prop.choice(ITEM_VARIANTS, "default"),
    selected: prop.boolean(false),
    disabled: prop.boolean(false),
    /** Buttons revealed by swiping toward the reading-start edge. When either
     * actions list is non-empty the row becomes a swipe row: its regions slide
     * over the trays on `data-swipe-x`, and committed opens project
     * `data-swipe-open`. */
    actionsStart: prop.list<Child>([]),
    /** Buttons revealed by swiping toward the reading-end edge. */
    actionsEnd: prop.list<Child>([]),
    /** Runs when a swipe travels past the full-swipe threshold; return true
     * when the action ran — the row then closes instead of staying open. */
    onFullSwipe: prop.fn<(key: string, side: SwipeSide, event: Event) => boolean>(),
  },
  setup({ props }) {
    const slots: Slots = {};
    // One behaviour per item: the row is the component's whole world, so the
    // gesture's key stays empty and open/close is this row's own fact. A list
    // that wants one-open-at-a-time coordinates through the behaviour's
    // controlled `open` atom directly — the component path stays uncontrolled.
    const swipe = createSwipeActions({
      onFullSwipe: (key, side, event) =>
        props.peek().onFullSwipe?.(key, side, event) ?? false,
      disabled: () => props.peek().disabled,
    });
    return {
      slots,
      view() {
        const p = props();
        // The two side regions are their slots' nodes; propSlot records each
        // element on instance.slots and leaves the description untouched.
        const leading: Description | null =
          p.leading.length === 0
            ? null
            : propSlot(slots, "leading", {
                tag: "div",
                attrs: { "data-slot": "item-leading", "data-part": "leading" },
                children: [...p.leading],
              });
        const content: Description = {
          tag: "div",
          attrs: { "data-slot": "item-content", "data-part": "content" },
          children: [
            contentSlot(slots, "content", "div"),
            p.title === ""
              ? null
              : {
                  tag: "div",
                  attrs: { "data-slot": "item-title", "data-part": "title" },
                  children: [p.title],
                },
            p.description === ""
              ? null
              : {
                  tag: "div",
                  attrs: { "data-slot": "item-description", "data-part": "description" },
                  children: [p.description],
                },
            ...p.children,
          ],
        };
        const trailing: Description | null =
          p.meta === "" && p.trailing.length === 0
            ? null
            : propSlot(slots, "trailing", {
                tag: "div",
                attrs: { "data-slot": "item-trailing", "data-part": "trailing" },
                children: [
                  p.meta === ""
                    ? null
                    : {
                        tag: "span",
                        attrs: { "data-slot": "item-meta", "data-part": "meta" },
                        children: [p.meta],
                      },
                  ...p.trailing,
                ],
              });

        const regions: (Description | null)[] = [leading, content, trailing];
        const hasActions = p.actionsStart.length > 0 || p.actionsEnd.length > 0;
        return {
          tag: "div",
          attrs: {
            "data-slot": "item",
            "data-swipe": hasActions ? "" : undefined,
            "data-size": p.size,
            "data-variant": p.variant,
            "data-selected": p.selected ? "" : undefined,
            "data-disabled": p.disabled ? "" : undefined,
          },
          children: hasActions
            ? [
                {
                  tag: "div",
                  attrs: { "data-part": "swipe-row", "data-slot": "item-swipe" },
                  children: [
                    p.actionsStart.length === 0
                      ? null
                      : {
                          tag: "div",
                          attrs: {
                            "data-part": "swipe-actions",
                            "data-side": "start",
                            "data-slot": "item-actions",
                          },
                          children: [...p.actionsStart],
                        },
                    {
                      tag: "div",
                      attrs: { "data-part": "swipe-content", "data-slot": "item-frame" },
                      children: regions,
                    },
                    p.actionsEnd.length === 0
                      ? null
                      : {
                          tag: "div",
                          attrs: {
                            "data-part": "swipe-actions",
                            "data-side": "end",
                            "data-slot": "item-actions",
                          },
                          children: [...p.actionsEnd],
                        },
                  ],
                },
              ]
            : regions,
        };
      },
      mount(element) {
        // The bind follows the props, not the mount: actions can appear or
        // disappear on update, and each transition binds or releases the
        // gesture exactly once. SSR never reaches here — view() carries the
        // trays into markup either way.
        let bound: Cleanup | undefined;
        const stop = effect(() => {
          const p = props();
          const active = p.actionsStart.length > 0 || p.actionsEnd.length > 0;
          if (active && bound === undefined) {
            bound = swipe.bind(element);
          } else if (!active && bound !== undefined) {
            bound();
            bound = undefined;
          }
        });
        return () => {
          stop();
          bound?.();
          swipe.dispose();
        };
      },
    };
  },
});
