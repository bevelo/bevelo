// The badge primitive: presentation only, in two parts.
//
// A badge carries no role and no state machine. What it owns is the two hooks a
// stylesheet selects — `data-variant` and `data-size` on the surface, and the
// decorative dot — plus the fact that the dot is hidden from the accessibility
// tree. There is no content slot: the word (or the host's nodes) is the
// wrapper's children, because SlotDefinition cannot carry text.
//
// The variant union is repeated here rather than imported from the view-based
// component, so this module does not depend on a definition that is on its way
// out; the two lists are pinned by the same public type and by tests.

//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.
import { definePrimitive } from "../primitive";

const BADGE_VARIANTS = [
  "default",
  "secondary",
  "destructive",
  "outline",
  "ghost",
  "link",
] as const;

export type PrimitiveBadgeVariant = (typeof BADGE_VARIANTS)[number];

export type PrimitiveBadgeOptions = {
  /** Text when the host passes no children. */
  label?: string;
  variant?: PrimitiveBadgeVariant;
  size?: "sm" | "md" | "lg";
  /** A leading colour dot, hidden from the accessibility tree. */
  dot?: boolean;
};

export type PrimitiveBadgeState = {
  variant: PrimitiveBadgeVariant;
  size: "sm" | "md" | "lg";
  dot: boolean;
};

export const badgePrimitive = definePrimitive<
  PrimitiveBadgeOptions,
  PrimitiveBadgeState
>({
  name: "badge",
  defaults: { label: "", variant: "default", size: "md", dot: false },
  options: {
    label: "string",
    variant: "string",
    size: "string",
    dot: "boolean",
  },
  state: (options) => ({
    variant: options.variant ?? "default",
    size: options.size ?? "md",
    dot: options.dot === true,
  }),
  sync: (options) => ({
    variant: options.variant ?? "default",
    size: options.size ?? "md",
    dot: options.dot === true,
  }),
  slots: (state, options) => ({
    root: {
      tag: "span",
      state: () => ({
        variant: state.variant,
        size: state.size,
        dot: state.dot,
        label: options.label ?? "",
      }),
      attrs: () => ({
        "data-slot": "badge",
        "data-variant": state.variant,
        "data-size": state.size,
      }),
    },
    dot: {
      tag: "span",
      when: () => state.dot,
      state: () => ({ variant: state.variant, size: state.size }),
      attrs: () => ({
        "data-slot": "badge-dot",
        "data-part": "dot",
        "aria-hidden": "true",
      }),
    },
  }),
});
