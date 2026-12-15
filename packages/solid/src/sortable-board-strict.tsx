// The strict multi-container sortable composition surface on Solid. The host
// composes containers and rows; Solid renders the parts. Every DOM effect
// (the drag engine, the lifted copy, autoscroll, focus) is
// the root slot's own binding, wired by the kernel.
//
// @experimental — may change in any minor release.

import { createContext, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { sortableBoardStrictPrimitive } from "@bevelo/core/primitives/sortable-board-strict";
import type {
  PrimitiveSortableBoardApi,
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardState,
} from "@bevelo/core/primitives/sortable-board-strict";
import type { PreviewStrategy, SettleStrategy } from "@bevelo/dnd/dom";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, HeadlessPropsSource, PartOptions } from "./headless";

type BoardHandle = HeadlessHandle<
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardState,
  PrimitiveSortableBoardApi
>;

const BoardContext = createContext<BoardHandle | undefined>();

const OPTION_KEYS = [
  "autoScroll",
  "motion",
  "sourceFor",
  "containers",
  "defaultContainers",
  "onBoardChange",
  "onBoardCommit",
  "multiSelect",
  "selectedIds",
  "onSelectionChange",
  "announcements",
  "itemLabel",
  "disabledIds",
  "hysteresis",
  "hitPoint",
  "preview",
  "containerFlow",
  "dropOutside",
  "activationDistance",
  "settleDurationMs",
  "patienceMs",
  "activationDelayMs",
  "activationDelayTolerance",
  "handleOnly",
  "dragOverlay",
  "animateGaps",
  "gapDurationMs",
  "gapEasing",
  "reducedMotion",
  "disabled",
  "label",
  "id",
  "idSeed",
  "keyboardInstructions",
] as const;

function useBoard(part: string): BoardHandle {
  const handle = useContext(BoardContext);
  if (handle === undefined) {
    throw new Error(part + " must be rendered inside SortableBoardStrictRoot");
  }
  return handle;
}


export type SortableBoardStrictRootProps = Omit<PrimitiveSortableBoardOptions<PreviewStrategy>, "onBoardChange" | "onSelectionChange"> & {
  readonly onBoardChange?: ((containers: readonly { readonly id: string; readonly items: readonly string[] }[]) => void) | undefined;
  readonly onSelectionChange?: ((ids: string[]) => void) | undefined;
  /** Edge scrolling while a pointer drag is active. */
  readonly autoScroll?: PrimitiveSortableBoardOptions["autoScroll"];
  /**
   * How a drop lands, such as `springSettle()` from `@bevelo/dnd`. Without it a
   * positive `settleDurationMs` glides the card into place, and 0 snaps.
   */
  readonly motion?: SettleStrategy;
  /**
   * The virtualizer of a container that renders only a window of its rows, such as a
   * `createVirtualizer` instance: every row stays a drop target and a keyboard step
   * scrolls its slot into view.
   */
  readonly sourceFor?: PrimitiveSortableBoardOptions["sourceFor"];
  /** Markup, or a function of the root state whose `value` is the committed board. */
  readonly children?: JSX.Element | ((state: Record<string, unknown>) => JSX.Element);
  readonly render?: HeadlessPartRender<Record<string, unknown>>;
  readonly tag?: string;
  readonly ref?: unknown;
  readonly [key: string]: unknown;
};

export function SortableBoardStrictRoot(props: SortableBoardStrictRootProps): JSX.Element {
  const [options, host] = splitProps(props, OPTION_KEYS);
  const handle = usePrimitive(sortableBoardStrictPrimitive, () => ({ ...options })) as BoardHandle;
  const elementProps = (() => {
    const next = { ...(host as Record<string, unknown>) };
    for (const key of ["render", "tag", "ref"]) delete next[key];
    next["ref"] = props.ref;
    next["children"] = props.children;
    return next;
  }) as HeadlessPropsSource;

  return (
    <BoardContext.Provider value={handle}>
      {usePart(handle, "root", elementProps, props.render, props.tag === undefined ? undefined : { tag: props.tag })}
    </BoardContext.Provider>
  );
}

interface PartProps {
  readonly children?: JSX.Element | ((state: Record<string, unknown>) => JSX.Element);
  readonly render?: HeadlessPartRender<Record<string, unknown>>;
  readonly tag?: string;
  readonly ref?: unknown;
  readonly [key: string]: unknown;
}

/** One board part: the host's props over the primitive's, at an optional container and index. */
function useBoardPart(
  component: string,
  name: string,
  props: PartProps & { readonly containerId?: string | undefined; readonly index?: number | undefined; readonly itemId?: string | undefined },
  fallback?: (state: { readonly text?: string }) => string,
): JSX.Element {
  const handle = useBoard(component);
  const [local, host] = splitProps(props, ["children", "containerId", "index", "itemId", "render", "tag"]);
  const address: PartOptions = {
    get index() {
      return local.index;
    },
    get id() {
      return local.itemId;
    },
    get scope() {
      return local.containerId;
    },
    get tag() {
      return local.tag;
    },
  };
  // Children stay a function: reading `local.children` here would build the
  // host's JSX again every time the part re-reads its props.
  const children = (state: Record<string, unknown>): JSX.Element => {
    const own = local.children;
    if (typeof own === "function") return own(state);
    if (own !== undefined) return own;
    return fallback === undefined ? null : fallback(state as { readonly text?: string });
  };
  const source = (() => ({ ...(host as Record<string, unknown>), children })) as HeadlessPropsSource;
  return usePart(handle, name, source, local.render, address);
}

export type SortableBoardStrictInstructionsProps = PartProps;

export function SortableBoardStrictInstructions(props: SortableBoardStrictInstructionsProps): JSX.Element {
  return useBoardPart("SortableBoardStrictInstructions", "instructions", props, (state) => state.text ?? "");
}

export type SortableBoardStrictAnnouncerProps = PartProps;

/** The live region; the binding writes each announcement into it. */
export function SortableBoardStrictAnnouncer(props: SortableBoardStrictAnnouncerProps): JSX.Element {
  return useBoardPart("SortableBoardStrictAnnouncer", "announcer", props);
}

export type SortableBoardStrictContainerProps = PartProps & { readonly containerId: string };

export function SortableBoardStrictContainer(props: SortableBoardStrictContainerProps): JSX.Element {
  return useBoardPart("SortableBoardStrictContainer", "container", props);
}

export type SortableBoardStrictEmptyProps = PartProps & { readonly containerId: string };

/** Placeholder content for a container whose committed board is empty; renders nothing otherwise. */
export function SortableBoardStrictEmpty(props: SortableBoardStrictEmptyProps): JSX.Element {
  return useBoardPart("SortableBoardStrictEmpty", "empty", props);
}

/** `itemId` keeps a card's identity stable while its position or container changes; `index` is the positional compatibility form. */
type SortableBoardStrictPositionProps =
  | { readonly itemId: string; readonly index?: number }
  | { readonly itemId?: undefined; readonly index: number };

export type SortableBoardStrictHandleProps = PartProps & { readonly containerId: string } & SortableBoardStrictPositionProps;

export function SortableBoardStrictHandle(props: SortableBoardStrictHandleProps): JSX.Element {
  return useBoardPart("SortableBoardStrictHandle", "handle", props);
}

export type SortableBoardStrictItemProps = PartProps & { readonly containerId: string } & SortableBoardStrictPositionProps;

export function SortableBoardStrictItem(props: SortableBoardStrictItemProps): JSX.Element {
  return useBoardPart("SortableBoardStrictItem", "item", props);
}
