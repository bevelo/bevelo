/**
 * @stable
 */
import {
  createElement,
  Fragment,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import { accordionPrimitive } from "@ui-kit/core";
import type { AccordionItem } from "@ui-kit/core";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path for the accordion.
//
// The primitive owns the open set (normalisation, the controlled value and the
// uncontrolled copy, the single/multiple policy, `collapsible: false`), the
// roving tab stop (`focused`/`focusValue`) and the movement model (which item an
// arrow, Home or End goes to, skipping disabled items and clamping at the ends).
// It also owns the ids and the heading level.
//
// What stays here is exactly the DOM the kernel cannot have: after an arrow, Home
// or End the primitive has already moved the tab stop, and this wrapper focuses
// the trigger whose `data-value` is the new `focusValue()`. The tab stop itself
// is written by the primitive on every trigger, so there is no second writer of
// `tabindex`.
//
// Each item is its own component because the parts are addressed by item index:
// calling `usePart` once per item in the accordion's body would break the rules
// of hooks as soon as the item list changes length.

/** The part state a row's render functions see. */
interface AccordionRowState {
  readonly value: string;
  readonly label: string;
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly disabled: boolean;
  readonly tabStop?: boolean;
}

type Handle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

export type AccordionProps = {
  /** The host's open set. A present value makes the accordion controlled. */
  value?: readonly string[];
  /** What is open when the host does not control it. */
  defaultValue?: readonly string[];
  /** Whether several items may be open at once. */
  type?: "single" | "multiple";
  /** In single mode, whether the open item may be closed again. */
  collapsible?: boolean;
  /** Disables every trigger at once. */
  disabled?: boolean;
  /** Heading level around each trigger, clamped to 1..6. */
  headingLevel?: number;
  /** Keeps a closed panel in the DOM, marked `hidden`, for CSS animation. */
  keepMounted?: boolean;
  /** The disclosures, in render order. */
  items?: readonly AccordionItem[];
  /** Id prefix for the trigger and panel ids. */
  id?: string;
  /** Reports the next open set; the host owns what follows. */
  onChange?: (values: string[]) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (values: string[]) => void;
  className?: string;
  style?: CSSProperties;
  /** Replace the accordion's root element. */
  render?: RenderProp<PartElementProps<Record<string, unknown>>, Record<string, unknown>>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** One section: its wrapper, heading, trigger and panel. */
function AccordionRow(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly item: AccordionItem;
}): ReactNode {
  const { handle, index, item } = props;
  const address = { index };

  const trigger = usePart<AccordionRowState>(
    handle,
    "trigger",
    { children: item.label },
    undefined,
    address,
  );
  const header = usePart<Record<string, unknown>>(
    handle,
    "header",
    { children: trigger },
    undefined,
    address,
  );
  const content =
    item.content === undefined ? undefined : descriptionNodes(item.content);
  const panel = usePart<Record<string, unknown>>(
    handle,
    "panel",
    content === undefined ? {} : { children: content },
    undefined,
    address,
  );

  return usePart<Record<string, unknown>>(
    handle,
    "item",
    { children: createElement(Fragment, null, header, panel) },
    undefined,
    address,
  );
}

export function Accordion(props: AccordionProps): ReactNode {
  const {
    value,
    defaultValue,
    type = "single",
    collapsible = true,
    disabled = false,
    headingLevel = 3,
    keepMounted = false,
    items = [],
    id,
    onChange,
    onValueChange,
    className,
    style,
    render,
    ref: hostRef,
    ...element
  } = props;

  const handle = usePrimitive(accordionPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    type,
    collapsible,
    disabled,
    headingLevel,
    keepMounted,
    items,
    ...(id === undefined ? {} : { id }),
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
  });

  const rows = items.map((item, index) =>
    createElement(AccordionRow, {
      key: item.value,
      handle: handle as unknown as Handle,
      index,
      item,
    }),
  );

  return usePart<Record<string, unknown>>(
    handle as unknown as Handle,
    "root",
    {
      ...element,
      className,
      style,
      ...(hostRef === undefined ? {} : { ref: hostRef }),
      children: rows,
    },
    render,
  );
}

export { AccordionRoot, AccordionItem, AccordionTrigger, AccordionPanel, AccordionSurface } from "./accordion-parts";
export type { AccordionRootProps } from "./accordion-parts";
