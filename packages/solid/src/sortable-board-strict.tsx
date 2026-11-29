// The strict multi-container sortable composition surface on Solid. The host
// composes containers and rows; Solid renders the parts. Every DOM effect
// (measurement, input, the drag copy, autoscroll, focus, timers) is
// `bindSortableBoard` from core, bound once to the root element.
//
// @experimental — the shape may change in any minor release.

import { createContext, onCleanup, onMount, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { sortableBoardStrictPrimitive } from "@ui-kit/core/primitives/sortable-board-strict";
import type {
  PrimitiveSortableBoardApi,
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardState,
} from "@ui-kit/core/primitives/sortable-board-strict";
import { bindSortableBoard, sortableBoardMotionOptions } from "@ui-kit/core/bindings/sortable-board";
import type { SortableBoardBindingProps } from "@ui-kit/core/bindings/sortable-board";
import type { DragOverlayMotion } from "@ui-kit/dom";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, HeadlessPropsSource, PartOptions } from "./headless";

type BoardHandle = HeadlessHandle<
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardState,
  PrimitiveSortableBoardApi
>;

const BoardContext = createContext<BoardHandle | undefined>();

const OPTION_KEYS = [
  "containers",
  "defaultContainers",
  "onBoardChange",
  "multiSelect",
  "selectedIds",
  "onSelectionChange",
  "announcements",
  "modifiers",
  "activationDistance",
  "settleDurationMs",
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

function chainRefs(refs: readonly unknown[]): (value: unknown) => void {
  return (value) => {
    for (const ref of refs) {
      if (ref === null || ref === undefined) continue;
      if (typeof ref === "function") {
        (ref as (node: unknown) => void)(value);
        continue;
      }
      if (typeof ref === "object") {
        (ref as { current?: unknown }).current = value;
      }
    }
  };
}

export type SortableBoardStrictRootProps = Omit<PrimitiveSortableBoardOptions, "onBoardChange" | "onSelectionChange"> & {
  readonly onBoardChange?: ((containers: readonly { readonly id: string; readonly items: readonly string[] }[]) => void) | undefined;
  readonly onSelectionChange?: ((ids: string[]) => void) | undefined;
  /** Edge scrolling while a pointer drag is active. */
  readonly autoScroll?: SortableBoardBindingProps["autoScroll"];
  /**
   * Motion for the drag copy and the rows that move aside, such as
   * `createDragMotion()` from `@ui-kit/motion`. Without it the copy follows the
   * pointer exactly and rows slide on a CSS transition.
   */
  readonly motion?: DragOverlayMotion;
  /**
   * Brings a keyboard-moved row's slot into view. A virtual list passes its
   * `scrollToIndex` here, since the rows around that slot may not be rendered;
   * without it the nearest rendered row is scrolled into view.
   */
  readonly onRevealItem?: SortableBoardBindingProps["onRevealItem"];
  /** Markup, or a function of the root state whose `value` is the committed board. */
  readonly children?: JSX.Element | ((state: Record<string, unknown>) => JSX.Element);
  readonly render?: HeadlessPartRender<Record<string, unknown>>;
  readonly tag?: string;
  readonly ref?: unknown;
  readonly [key: string]: unknown;
};

export function SortableBoardStrictRoot(props: SortableBoardStrictRootProps): JSX.Element {
  const [options, host] = splitProps(props, OPTION_KEYS);
  const handle = usePrimitive(sortableBoardStrictPrimitive, () => ({
    ...options,
    ...sortableBoardMotionOptions(options as PrimitiveSortableBoardOptions, props.motion),
  })) as BoardHandle;
  let root: HTMLElement | undefined;
  const binding = (): SortableBoardBindingProps => ({
    ...(props.autoScroll === undefined ? {} : { autoScroll: props.autoScroll }),
    ...(props.motion === undefined ? {} : { motion: props.motion }),
    ...(props.onRevealItem === undefined ? {} : { onRevealItem: props.onRevealItem }),
    ...(options.reducedMotion === undefined ? {} : { reducedMotion: options.reducedMotion }),
  });
  onMount(() => {
    if (root === undefined) return;
    onCleanup(bindSortableBoard(root, handle.instance, binding));
  });

  const elementProps = (() => {
    const next = { ...(host as Record<string, unknown>) };
    for (const key of ["render", "tag", "ref", "autoScroll", "motion", "onRevealItem"]) delete next[key];
    next["ref"] = chainRefs([
      (value: unknown) => {
        root = value instanceof HTMLElement ? value : undefined;
      },
      props.ref,
    ]);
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
  props: PartProps & { readonly containerId?: string; readonly index?: number },
  fallback?: (state: { readonly text?: string }) => string,
): JSX.Element {
  const handle = useBoard(component);
  const [local, host] = splitProps(props, ["children", "containerId", "index", "render", "tag"]);
  const address: PartOptions = {
    get index() {
      return local.index;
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

export type SortableBoardStrictHandleProps = PartProps & {
  readonly containerId: string;
  /** Position among the rows inside this container, matching the repeated primitive part. */
  readonly index: number;
};

export function SortableBoardStrictHandle(props: SortableBoardStrictHandleProps): JSX.Element {
  return useBoardPart("SortableBoardStrictHandle", "handle", props);
}

export type SortableBoardStrictItemProps = PartProps & {
  readonly containerId: string;
  /** Position among the rows inside this container, matching the repeated primitive part. */
  readonly index: number;
};

export function SortableBoardStrictItem(props: SortableBoardStrictItemProps): JSX.Element {
  return useBoardPart("SortableBoardStrictItem", "item", props);
}
