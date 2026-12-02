// ButtonGroup — several buttons as one labelled unit.
//
// A group is ARIA and CSS, not behaviour, so this is a headless layout primitive:
// `buttonGroupPrimitive` owns the role, the name, the orientation and the
// data-attached flag, and React renders one element and the children the host put
// in it, and nothing else. The name belongs to the group, which is what makes a
// screen reader announce "Text style, group" instead of three unrelated buttons.
//
// It deliberately does not manage focus. Tab reaches every button in DOM order
// and the arrow keys stay the host's business. A roving group (one tab stop,
// arrows inside) is a different component — `toggle-group` — because there the
// item that keeps focus is the selected one, so focus and selection move
// together. Adding the keys here would take them away from a host whose buttons
// do their own thing (an editor toolbar, a split button, a group of links), and
// a group that announces itself as one control would then be lying.
//
// `render` replaces the container element. The props it receives are the part's:
// the group's role, name, orientation and data-attached, plus the host's own
// class/data and the children, so a host that spreads them keeps exactly the
// attributes the stylesheet and the accessibility tree key on and loses nothing
// but the div. The state is the primitive's snapshot with the group's own facts
// (`orientation`, `attached`) alongside it; a group has no machine, so the rest
// of the snapshot is the empty value.
//
// @stable — follows semver.

import type { ReactElement, ReactNode, Ref } from "react";
import { buttonGroupPrimitive } from "@bevelo/core/primitives/button";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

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
  /**
   * Replaces the container element, exactly as the generated wrappers' `render`
   * does: it receives `role`, `aria-label`, `aria-orientation`, the
   * `data-attached` flag, the host's `data-*` and `className`, the `ref` and the
   * children, and decides the tag. The state is the primitive layer's snapshot;
   * a group has no machine, so `state.state` is undefined and the group's own
   * facts are `orientation` and `attached` (read through the index signature).
   *
   * The group is ARIA and layout, so there is no behaviour to forward: a host
   * that spreads these props keeps the name and the orientation the stylesheet
   * keys on, which is the whole contract.
   */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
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
  render,
  ...data
}: ButtonGroupProps): ReactElement {
  // `label` is required by the type, but JavaScript (or a spread from untyped
  // data) can still hand over an empty string. The primitive omits
  // `aria-label=""`: an empty name is not a missing one, so the failure stays
  // visible in the DOM and in the accessibility tree instead of being papered
  // over.
  const handle = usePrimitive(buttonGroupPrimitive, {
    label: label ?? "",
    orientation,
    attached,
  });
  // The host's `data-*` keep React's own attribute semantics; the kit's
  // attributes come from the primitive. The adapter merges the two, so a host
  // class joins, the ref chains, and the group still has its role, name and
  // orientation even when a spread only carries data.
  return usePart(
    handle as never,
    "root",
    {
      ...data,
      ...(className === undefined ? {} : { className }),
      ...(ref === undefined ? {} : { ref }),
      children,
    },
    render as never,
  ) as ReactElement;
}
