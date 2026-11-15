// ButtonGroup — several buttons as one labelled unit.
//
// A group is ARIA and CSS, not behaviour, so this is a React-level layout
// primitive rather than a @ui-kit/core component: it renders one element and the
// children the host put in it, and nothing else. The name belongs to the group,
// which is what makes a screen reader announce "Text style, group" instead of
// three unrelated buttons.
//
// It deliberately does not manage focus. Tab reaches every button in DOM order
// and the arrow keys stay the host's business. A roving group (one tab stop,
// arrows inside) is a different component — `toggle-group` — because there the
// item that keeps focus is the selected one, so focus and selection move
// together. Adding the keys here would take them away from a host whose buttons
// do their own thing (an editor toolbar, a split button, a group of links), and
// a group that announces itself as one control would then be lying.

import type { ReactElement, ReactNode, Ref } from "react";

/**
 * Attributes a host may pass through. `data-*` is the stylesheet's API (there is
 * no class vocabulary), so the pass-through is typed at the attribute level and
 * not as `Record<string, unknown>`.
 */
type DataAttributes = {
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/**
 * Props for {@link ButtonGroup}.
 *
 * `label` is required by type and has no fallback: it is the group's accessible
 * name, and the component cannot invent one. A caller without a short visible
 * label still has to write one — an unnamed `role=group` is announced as a bare
 * "group", which tells a screen reader user nothing about what the buttons do
 * together.
 */
export interface ButtonGroupProps extends DataAttributes {
  /** The group's accessible name, written to `aria-label`. */
  label: string;
  /** Layout direction; also the group's `aria-orientation`. Defaults to horizontal. */
  orientation?: "horizontal" | "vertical" | undefined;
  /** Shares one border between edges and rounds only the outer corners. Defaults to true. */
  attached?: boolean | undefined;
  /** A host class name. The kit's own look is keyed on attributes. */
  className?: string | undefined;
  children?: ReactNode;
  /** The group element, for measuring or anchoring a popover to the group. */
  ref?: Ref<HTMLDivElement> | undefined;
}

/**
 * Renders `div[role=group][aria-label][aria-orientation][data-attached]`.
 *
 * `attached={false}` drops the data attribute rather than writing "false": the
 * stylesheet keys on presence (`[data-attached]`), and a host reading the DOM
 * sees the same thing the CSS does.
 */
export function ButtonGroup({
  label,
  orientation = "horizontal",
  attached = true,
  className,
  children,
  ref,
  ...data
}: ButtonGroupProps): ReactElement {
  // `label` is required by the type, but JavaScript (or a spread from
  // untyped data) can still hand over an empty string. `aria-label=""` is an
  // empty name rather than a missing one, so it is omitted when empty: the
  // failure stays visible in the DOM and in the accessibility tree instead of
  // being silently papered over.
  return (
    <div
      {...data}
      ref={ref}
      role="group"
      aria-label={label === "" ? undefined : label}
      aria-orientation={orientation}
      data-attached={attached ? "" : undefined}
      className={className}
    >
      {children}
    </div>
  );
}
