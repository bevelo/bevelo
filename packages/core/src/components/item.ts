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
import type { Child, Description } from "../render";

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
  },
  setup({ props }) {
    const slots: Slots = {};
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

        return {
          tag: "div",
          attrs: {
            "data-slot": "item",
            "data-size": p.size,
            "data-variant": p.variant,
            "data-selected": p.selected ? "" : undefined,
            "data-disabled": p.disabled ? "" : undefined,
          },
          children: [leading, content, trailing],
        };
      },
    };
  },
});
