/**
 * @stable
 */
import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { SortableItem as SortableItemData } from "@bevelo/core";
import type { RenderProp } from "./primitive";
import {
  SortableRoot,
  SortableInstructions,
  SortableAnnouncer,
  SortableItem,
} from "./sortable-root";

// The one sortable entry point. `Sortable` is the whole list in one component,
// a facade over the composition parts this module also exports (`SortableRoot`,
// `SortableItem`, ... and the multi-container `SortableBoard*` parts): the flat
// props (`items` with labels, `onReorder`, the render escape hatch) map onto
// `SortableRoot` plus one `SortableItem` per row. The primitive owns the
// machine, the sensors, the measured keyboard step and the ARIA wiring; the
// adapter binding owns every DOM effect; React owns every element. The markup:
//
//   div[role=list][aria-describedby] > div[data-part=instructions] + div[role=listitem][data-id]...
//
// Controlled behaviour is the component's own: `items` is the rendered order, a
// drag only shows a prospective order by transform, and `onReorder` tells the
// host what to render next. A host that ignores it gets its rows back when the
// patience budget expires.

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
 * The root's options plus the host's own element props. `render` replaces
 * the root element while the component keeps its behaviour.
 */
export type SortableProps = {
  /** The rows, in the order to render them; the host owns this order. */
  items?: readonly SortableItemData[];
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

/** The root's render prop is loosely typed; the facade narrows it. */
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
    keyboardInstructions, animateGaps, gapDurationMs, reducedMotion,
    className, style, render, ref, ...element } = props;

  const rows = items ?? [];
  const ids = rows.map((item) => item.id);

  const content = createElement(
    Fragment,
    null,
    createElement(SortableInstructions, null),
    createElement(SortableAnnouncer, null),
    rows.map((item, index) =>
      createElement(SortableItem, { key: item.id, index }, item.label),
    ),
  );

  return createElement(
    SortableRoot,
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
      // The facade's render contract is narrower than the root's loose
      // one; the part props and state the host sees are unchanged.
      ...(render === undefined ? {} : { render: render as never }),
      ...(ref === undefined ? {} : { ref }),
    },
    content,
  );
}

Sortable.displayName = "sortable";

export {
  SortableAnnouncer,
  SortableHandle,
  SortableInstructions,
  SortableItem,
  SortableRoot,
  useSortableHandle,
} from "./sortable-root";
export type {
  SortableAnnouncerProps,
  SortableHandleProps,
  SortableInstructionsProps,
  SortableItemProps,
  SortableRootProps,
} from "./sortable-root";
export {
  SortableBoardAnnouncer,
  SortableBoardContainer,
  SortableBoardEmpty,
  SortableBoardHandle,
  SortableBoardInstructions,
  SortableBoardItem,
  SortableBoardRoot,
} from "./sortable-board";
export type {
  SortableBoardAnnouncerProps,
  SortableBoardContainerProps,
  SortableBoardEmptyProps,
  SortableBoardHandleProps,
  SortableBoardInstructionsProps,
  SortableBoardItemProps,
  SortableBoardRootProps,
} from "./sortable-board";

