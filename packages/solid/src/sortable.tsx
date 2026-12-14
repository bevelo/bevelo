// The Solid production sortable: a facade over the strict composition. The flat
// props (`items` with labels, `onReorder`, the render escape hatch) map onto
// `SortableStrictRoot` plus one `SortableStrictItem` per row. The strict primitive
// owns the machine, the sensors, the measured keyboard step and the ARIA wiring;
// the adapter binding owns every DOM effect; Solid owns every element. The
// markup:
//
//   div[role=list][aria-describedby] > div[data-part=instructions] + div[role=listitem][data-id]...
//
// Controlled behaviour is the component's own: `items` is the rendered order, a
// drag only shows a prospective order by transform, and `onReorder` tells the host
// what to render next. A host that ignores it gets its rows back when the patience
// budget expires.
//
// `scheduler` is accepted and ignored: the gap motion is a declarative CSS
// transition, so there is no frame loop to drive.
//
// @stable — follows semver.

import { For, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type {
  AttrValue,
  PrimitiveSortableStrictCommit,
  PrimitiveSortableStrictItemPartState,
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictRootPartState,
  SortableItem,
} from "@bevelo/core";
import type { PreviewStrategy } from "@bevelo/dnd/dom";
import type { HeadlessPartRender } from "./headless";
import {
  SortableStrictRoot,
  SortableStrictInstructions,
  SortableStrictAnnouncer,
  SortableStrictItem,
  useStrictSortableHandle,
} from "./sortable-strict";

/** A frame source, structurally the motion package's `Scheduler`. */
type SortableScheduler = {
  now(): number;
  request(callback: (now: number) => void): number;
  cancel(handle: number): void;
};

/** The root part's state, as a render function sees it. */
export type SortablePartState = PrimitiveSortableStrictRootPartState;

/** One row part's state, as `renderItem` sees it. */
export type SortableRowState = Omit<PrimitiveSortableStrictItemPartState, "id"> & { readonly id: string };

/** Rendering helpers the facade derives for one row. */
export interface SortableRowRenderContext {
  /** Spread these props on the row's handle element when `handleOnly` is used. */
  readonly handleProps: Readonly<Record<string, AttrValue>>;
}

/** Renders one row's content inside its sortable item part. */
export type SortableRenderItem<Item extends SortableItem> = (
  item: Item,
  state: SortableRowState,
  context: SortableRowRenderContext,
) => JSX.Element;

/** The generated row element's class, fixed or derived from its item. */
export type SortableItemClassName<Item extends SortableItem = SortableItem> =
  | string
  | ((item: Item) => string | undefined);

export type SortableProps<Item extends SortableItem = SortableItem> = Omit<
  PrimitiveSortableStrictOptions<PreviewStrategy>,
  "items" | "onSortChange" | "onSortCommit"
> & {
  /** The rows, in the order to render them; the host owns this order. */
  items?: readonly Item[];
  /** Called once per drag with the order the drag settled on and the rows that moved. */
  onReorder?: (ids: string[], activeIds: readonly string[]) => void;
  /** Renders rich row content inside the item part. */
  renderItem?: SortableRenderItem<Item>;
  /** The generated row element's class. */
  itemClassName?: SortableItemClassName<Item>;
  /** Accepted for compatibility; the motion is declarative and no frame source is read. */
  scheduler?: SortableScheduler;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the list element; the attributes, listeners and behaviour stay the kit's. */
  render?: HeadlessPartRender<SortablePartState>;
  /** The list element. A function or a `{ current }` box. */
  ref?: unknown;
} & {
  [key: `data-${string}`]: string | number | boolean | undefined;
  [key: `aria-${string}`]: string | number | boolean | undefined;
};

const HOST_KEYS = [
  "items",
  "onReorder",
  "renderItem",
  "itemClassName",
  "orientation",
  "activationDistance",
  "disabled",
  "label",
  "id",
  "keyboardInstructions",
  "animateGaps",
  "gapDurationMs",
  "scheduler",
  "reducedMotion",
] as const;

function SortableFacadeRow<Item extends SortableItem>(props: {
  readonly item: Item;
  readonly itemClassName?: SortableItemClassName<Item> | undefined;
  readonly renderItem?: SortableRenderItem<Item> | undefined;
}): JSX.Element {
  const sortable = useStrictSortableHandle();
  return (
    <SortableStrictItem
      itemId={props.item.id}
      className={typeof props.itemClassName === "function" ? props.itemClassName(props.item) : props.itemClassName}
    >
      {(state) => {
        if (props.renderItem === undefined) return props.item.label;
        const handleProps = sortable.part("handle", { id: props.item.id })?.attrs ?? {};
        return props.renderItem(props.item, state as SortableRowState, { handleProps });
      }}
    </SortableStrictItem>
  );
}

/**
 * A sortable list: items reorder by pointer or keyboard and the gap is closed
 * with motion.
 */
export function Sortable<Item extends SortableItem = SortableItem>(props: SortableProps<Item>): JSX.Element {
  const [local, element] = splitProps(props, HOST_KEYS);
  const items = (): readonly Item[] => local.items ?? [];
  const ids = () => items().map((item) => item.id);
  const itemLabel = (id: string): string => props.itemLabel?.(id) ?? items().find((item) => item.id === id)?.label ?? id;

  // Solid props are reactive getters: each option is read through `local` at the
  // JSX site so the compiler keeps the getter, and a host update reaches the
  // strict root. A conditional object spread would evaluate once at setup and
  // freeze the first value, which is what the keyboard-instructions update pins.
  return (
    <SortableStrictRoot
      items={ids()}
      itemLabel={itemLabel}
      onSortCommit={(change: PrimitiveSortableStrictCommit) => local.onReorder?.(change.ids, change.activeIds)}
      orientation={local.orientation}
      activationDistance={local.activationDistance}
      disabled={local.disabled}
      label={local.label}
      id={local.id}
      keyboardInstructions={local.keyboardInstructions}
      animateGaps={local.animateGaps}
      gapDurationMs={local.gapDurationMs}
      reducedMotion={local.reducedMotion}
      {...element}
      render={props.render}
      ref={props.ref}
    >
      <SortableStrictInstructions />
      <SortableStrictAnnouncer />
      <For each={items()}>
        {(item) => <SortableFacadeRow item={item} itemClassName={local.itemClassName} renderItem={local.renderItem} />}
      </For>
    </SortableStrictRoot>
  );
}
