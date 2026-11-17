// A card: a titled surface with a body and a footer.
//
// The card owns the surface, the heading relationship and the three parts a
// stylesheet selects; it does not own a composition API. A header with two
// actions is "action", a rich footer is "footer", and the body is the content
// slot — the host's nodes arrive there and the card's own children follow it.
// The rejected alternative was the reference's five Card/CardHeader/CardTitle/
// CardContent/CardFooter components: every host would spell out three nested
// divs to describe one surface, and the part hooks they exist for are written
// once here instead.
//
// A titled card is a named "group", so a screen reader can enter it by name. An
// untitled card carries no role: a nameless group is an announcement with
// nothing in it.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { contentSlot, defineComponent, prop, propSlot } from "../component";
import type { Slots } from "../component";
import { lazyInstanceId } from "../id";
import type { Child, Description } from "../render";

export const card = defineComponent({
  name: "card",
  props: {
    /** The heading. Empty means the card has no name (and no group role). */
    title: prop.text(""),
    /** A second line under the heading. */
    description: prop.text(""),
    /** The two sizes the stylesheet has spacing rules for. */
    size: prop.choice(["sm", "default"] as const, "default"),
    /** The host's body content, after the content slot. */
    children: prop.list<Child>([]),
    /** Controls rendered at the header's trailing edge. */
    action: prop.list<Child>([]),
    /** The footer's content. An empty list renders no footer. */
    footer: prop.list<Child>([]),
  },
  setup({ props }) {
    const slots: Slots = {};
    // Lazy, so a card whose title is empty never spends an id.
    const autoId = lazyInstanceId("card");

    return {
      slots,
      view() {
        const p = props();
        const headingId = p.title === "" ? undefined : autoId();
        const named = headingId !== undefined || p.action.length > 0;
        // The action row and the footer are the nodes their slots fill, so the
        // adapter that owns React nodes can mount them there; propSlot records
        // each element on instance.slots and changes nothing else about it.
        const action: Description | null =
          p.action.length === 0
            ? null
            : propSlot(slots, "action", {
                tag: "div",
                attrs: { "data-slot": "card-action", "data-part": "action" },
                children: [...p.action],
              });

        const header: Description | null = named
          ? {
              tag: "div",
              attrs: { "data-slot": "card-header" },
              children: [
                p.title === ""
                  ? null
                  : {
                      tag: "div",
                      attrs: {
                        id: headingId,
                        "data-slot": "card-title",
                        "data-part": "title",
                      },
                      children: [p.title],
                    },
                p.description === ""
                  ? null
                  : {
                      tag: "div",
                      attrs: { "data-slot": "card-description", "data-part": "description" },
                      children: [p.description],
                    },
                action,
              ],
            }
          : null;

        const footer: Description | null =
          p.footer.length === 0
            ? null
            : propSlot(slots, "footer", {
                tag: "div",
                attrs: { "data-slot": "card-footer", "data-part": "footer" },
                children: [...p.footer],
              });

        return {
          tag: "div",
          attrs: {
            "data-slot": "card",
            "data-size": p.size,
            role: named ? "group" : undefined,
            "aria-labelledby": headingId,
            // The root is the component itself, so it marks no part: a part name
            // on the element a host styles as "card" is noise in the tree.
          },
          // The body is a named part, not the slot itself: a stylesheet selects
          // card-content for the body's padding, and the slot's element is what
          // the adapter fills inside it. Slot first, so a portal target survives
          // every patch; the description children follow it in the same body.
          children: [
            header,
            {
              tag: "div",
              attrs: { "data-slot": "card-content", "data-part": "content" },
              children: [contentSlot(slots, "content", "div"), ...p.children],
            },
            footer,
          ],
        };
      },
    };
  },
});
