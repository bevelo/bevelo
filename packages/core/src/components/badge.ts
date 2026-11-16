// A badge: a short status word or count that sits on another surface.
//
// Presentation only, and deliberately so. A badge carries no role: it reads as
// its own text, and the thing a reader needs is the word or the number. A
// "status" or "note" role would announce a container around three characters.
// The rejected alternative was the reference's badge as a link or button
// surface, which is an interactive pill with its own activation contract and
// belongs with the control it would become, not here.
//
// The dot is decorative: it repeats in colour what the label already says, so it
// is hidden from the accessibility tree rather than announced as a second fact.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { contentSlot, defineComponent, prop } from "../component";
import type { Slots } from "../component";
import type { Child, Description } from "../render";

/** The six looks the ported stylesheet selects. */
export const BADGE_VARIANTS = [
  "default",
  "secondary",
  "destructive",
  "outline",
  "ghost",
  "link",
] as const;

export type BadgeVariant = (typeof BADGE_VARIANTS)[number];

export const badge = defineComponent({
  name: "badge",
  props: {
    /** Text when the host passes no children. */
    label: prop.text(""),
    /** Content nodes; composition by description. */
    children: prop.list<Child>([]),
    variant: prop.choice(BADGE_VARIANTS, "default"),
    size: prop.choice(["sm", "md", "lg"] as const, "md"),
    /** A leading colour dot, hidden from the accessibility tree. */
    dot: prop.boolean(false),
  },
  setup({ props }) {
    const slots: Slots = {};
    return {
      slots,
      view() {
        const p = props();
        const dot: Description | null = p.dot
          ? {
              tag: "span",
              attrs: {
                "data-slot": "badge-dot",
                "data-part": "dot",
                "aria-hidden": "true",
              },
            }
          : null;
        return {
          tag: "span",
          attrs: {
            "data-slot": "badge",
            "data-variant": p.variant,
            "data-size": p.size,
          },
          children: [
            dot,
            contentSlot(slots, "content", "span"),
            ...(p.children.length > 0 ? p.children : [p.label]),
          ],
        };
      },
    };
  },
});
