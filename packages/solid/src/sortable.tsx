// The Solid production sortable: a facade over the strict composition. The flat
// props (`items` with labels, `onReorder`, the render escape hatch) map onto
// `SortableStrictRoot` plus one `SortableStrictItem` per row. The strict primitive
// owns the machine, the sensors, the measured keyboard step and the ARIA wiring;
// the adapter binding owns every DOM effect; Solid owns every element. The markup
// is unchanged:
//
//   div[role=list][aria-describedby] > div[data-part=instructions] + div[role=listitem][data-id]...
//
// Controlled behaviour is the component's own: `items` is the rendered order, a
// drag only shows a prospective order by transform, and `onReorder` tells the host
// what to render next. A host that ignores it gets its rows back when the patience
// budget expires.
//
// `scheduler` is accepted for source compatibility and no longer read: the gap
// motion is a declarative CSS transition now, so there is no frame loop left to
// drive.
//
// @stable — follows semver.

import { For, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { SortableItem } from "@bevelo/core";
import type { HeadlessPartRender } from "./headless";
import {
  SortableStrictRoot,
  SortableStrictInstructions,
  SortableStrictAnnouncer,
  SortableStrictItem,
} from "./sortable-strict";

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

/**
 * A sortable list: items reorder by pointer or keyboard and the gap is closed
 * with motion.
 */
export function Sortable(props: SortableProps): JSX.Element {
  const [local, element] = splitProps(props, HOST_KEYS);
  const items = (): readonly SortableItem[] => local.items ?? [];
  const ids = () => items().map((item) => item.id);

  // Solid props are reactive getters: each option is read through `local` at the
  // JSX site so the compiler keeps the getter, and a host update reaches the
  // strict root. A conditional object spread would evaluate once at setup and
  // freeze the first value, which is what the keyboard-instructions update pins.
  return (
    <SortableStrictRoot
      items={ids()}
      onSortChange={local.onReorder}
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
      render={props.render as never}
      ref={props.ref}
    >
      <SortableStrictInstructions />
      <SortableStrictAnnouncer />
      <For each={items()}>
        {(item, index) => (
          <SortableStrictItem index={index()}>{item.label}</SortableStrictItem>
        )}
      </For>
    </SortableStrictRoot>
  );
}
