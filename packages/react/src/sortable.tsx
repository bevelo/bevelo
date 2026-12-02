/**
 * @stable
 */
import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { SortableItem } from "@bevelo/core";
import type { RenderProp } from "./primitive";
import {
  SortableStrictRoot,
  SortableStrictInstructions,
  SortableStrictAnnouncer,
  SortableStrictItem,
} from "./sortable-strict";

// `Sortable` is the production surface, a facade over the strict composition:
// the flat props (`items` with labels, `onReorder`, the render escape hatch)
// map onto `SortableStrictRoot` plus one `SortableStrictItem` per row. The
// strict primitive owns the machine, the sensors, the measured keyboard step
// and the ARIA wiring; the adapter binding owns every DOM effect; React owns
// every element. The markup is unchanged:
//
//   div[role=list][aria-describedby] > div[data-part=instructions] + div[role=listitem][data-id]...
//
// Controlled behaviour is the component's own: `items` is the rendered order, a
// drag only shows a prospective order by transform, and `onReorder` tells the
// host what to render next. A host that ignores it gets its rows back when the
// patience budget expires.
//
// `scheduler` is accepted for source compatibility and no longer read: the gap
// motion is a declarative CSS transition now, so there is no frame loop left to
// drive.

/** A frame source, structurally the motion package's `Scheduler`. */
type SortableScheduler = {
  now(): number;
  request(callback: (now: number) => void): number;
  cancel(handle: number): void;
};

/** The root part's state, as a render function sees it. */
interface SortablePartState {
  readonly phase: "idle" | "pending" | "dragging" | "settling";
  readonly activeId: string | undefined;
  readonly overId: string | undefined;
  readonly orientation: "vertical" | "horizontal";
  readonly disabled: boolean;
  readonly instructionsId: string;
}

/**
 * Props for `Sortable`.
 *
 * The strict root's options plus the host's own element props. `render` replaces
 * the root element while the component keeps its behaviour.
 */
export type SortableProps = {
  /** The rows, in the order to render them; the host owns this order. */
  items?: readonly SortableItem[];
  /** Called once per drag with the id order the drag settled on. */
  onReorder?: (ids: string[]) => void;
  /** The axis the list runs along. */
  orientation?: "vertical" | "horizontal";
  /** Pointer travel, in pixels, that turns a press into a drag. */
  activationDistance?: number;
  disabled?: boolean;
  /** Accessible name for the list. */
  label?: string;
  /** Id prefix for the instructions element. Pass it for a stable server id. */
  id?: string;
  /** The keyboard contract announced through aria-describedby. */
  keyboardInstructions?: string;
  /** Whether the rows a drag displaces animate to their new slots instead of jumping. */
  animateGaps?: boolean;
  /** How long a gap closing takes, in milliseconds. 0 means instant. */
  gapDurationMs?: number;
  /** Accepted for compatibility; the motion is declarative and no frame source is read. */
  scheduler?: SortableScheduler;
  /** Overrides the platform's reduced-motion answer. */
  reducedMotion?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Replace the list element; the attributes, listeners and behaviour stay the kit's. */
  render?: RenderProp<PartElementPropsShim, SortablePartState>;
  /** The list element. */
  ref?: Ref<HTMLElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The strict root's render prop is loosely typed; the facade keeps the legacy shape. */
type PartElementPropsShim = Record<string, unknown> & {
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
};

/**
 * A sortable list: items reorder by pointer or keyboard and the gap is closed
 * with motion.
 */
export function Sortable(props: SortableProps): ReactNode {
  const { items, onReorder, orientation, activationDistance, disabled, label, id,
    keyboardInstructions, animateGaps, gapDurationMs, scheduler: _scheduler, reducedMotion,
    className, style, render, ref, ...element } = props;

  const rows = items ?? [];
  const ids = rows.map((item) => item.id);

  const content = createElement(
    Fragment,
    null,
    createElement(SortableStrictInstructions, null),
    createElement(SortableStrictAnnouncer, null),
    rows.map((item, index) =>
      createElement(SortableStrictItem, { key: item.id, index }, item.label),
    ),
  );

  return createElement(
    SortableStrictRoot,
    {
      items: ids,
      ...(onReorder === undefined ? {} : { onSortChange: onReorder }),
      ...(orientation === undefined ? {} : { orientation }),
      ...(activationDistance === undefined ? {} : { activationDistance }),
      ...(disabled === undefined ? {} : { disabled }),
      ...(label === undefined ? {} : { label }),
      ...(id === undefined ? {} : { id }),
      ...(keyboardInstructions === undefined ? {} : { keyboardInstructions }),
      ...(animateGaps === undefined ? {} : { animateGaps }),
      ...(gapDurationMs === undefined ? {} : { gapDurationMs }),
      ...(reducedMotion === undefined ? {} : { reducedMotion }),
      ...element,
      ...(className === undefined ? {} : { className }),
      ...(style === undefined ? {} : { style }),
      // The facade's render contract is narrower than the strict root's loose
      // one; the part props and state the host sees are unchanged.
      ...(render === undefined ? {} : { render: render as never }),
      ...(ref === undefined ? {} : { ref }),
    },
    content,
  );
}

Sortable.displayName = "sortable";

export { SortableRoot, SortableInstructions } from "./sortable-parts";
export type { SortableRootProps } from "./sortable-parts";
