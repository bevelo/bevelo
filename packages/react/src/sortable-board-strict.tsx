// The strict multi-container sortable composition surface on React. The host
// composes containers and rows; React renders the parts. Every DOM effect
// (measurement, input, the drag copy, autoscroll, focus, timers) is
// `bindSortableBoard` from core, bound once to the root element.
//
// @experimental — the shape may change in any minor release.

import { createContext, useContext, useMemo, useRef } from "react";
import type { ReactNode, Ref } from "react";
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
import type { HeadlessHandle } from "./headless";
import { mergeRefs } from "./primitive";
import type { RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

type BoardHandle = HeadlessHandle<
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardState,
  PrimitiveSortableBoardApi
>;

const BoardContext = createContext<BoardHandle | null>(null);

const OPTION_NAMES = new Set([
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
]);

const BINDING_NAMES = new Set(["autoScroll", "motion", "onRevealItem"]);

function useBoard(part: string): BoardHandle {
  const handle = useContext(BoardContext);
  if (handle === null) throw new Error(part + " must be rendered inside SortableBoardStrictRoot");
  return handle;
}

function splitRootProps(props: SortableBoardStrictRootProps): {
  options: PrimitiveSortableBoardOptions;
  host: Record<string, unknown>;
} {
  const options: Record<string, unknown> = {};
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (key === "children" || key === "render" || key === "tag" || key === "ref" || BINDING_NAMES.has(key)) continue;
    if (OPTION_NAMES.has(key)) options[key] = value;
    else host[key] = value;
  }
  return { options: options as PrimitiveSortableBoardOptions, host };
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
  readonly children?: ReactNode | ((state: Record<string, unknown>) => ReactNode);
  readonly render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  readonly tag?: string;
  readonly ref?: Ref<HTMLElement>;
  readonly [key: string]: unknown;
};

export function SortableBoardStrictRoot(props: SortableBoardStrictRootProps): ReactNode {
  const { options, host } = splitRootProps(props);
  const handle = usePrimitive(sortableBoardStrictPrimitive, {
    ...options,
    ...sortableBoardMotionOptions(options, props.motion),
  }) as BoardHandle;
  const root = useRef<HTMLElement | null>(null);
  const binding = useRef<SortableBoardBindingProps>({});
  binding.current = {
    ...(props.autoScroll === undefined ? {} : { autoScroll: props.autoScroll }),
    ...(props.motion === undefined ? {} : { motion: props.motion }),
    ...(props.onRevealItem === undefined ? {} : { onRevealItem: props.onRevealItem }),
    ...(options.reducedMotion === undefined ? {} : { reducedMotion: options.reducedMotion }),
  };
  useIsomorphicLayoutEffect(() => {
    const node = root.current;
    if (node === null) return;
    return bindSortableBoard(node, handle.instance, () => binding.current);
  }, [handle.instance]);

  const rootNode = usePart(
    handle,
    "root",
    {
      ...host,
      ref: mergeRefs((element: HTMLElement | null) => {
        root.current = element;
      }, props.ref),
      children: props.children,
    },
    props.render,
    props.tag === undefined ? undefined : { tag: props.tag },
  );
  return <BoardContext.Provider value={handle}>{rootNode}</BoardContext.Provider>;
}

interface PartProps {
  readonly children?: ReactNode;
  readonly render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  readonly tag?: string;
  readonly ref?: Ref<HTMLElement>;
  readonly [key: string]: unknown;
}

/** One board part: the host's props over the primitive's, at an optional container and index. */
function useBoardPart(
  component: string,
  name: string,
  props: PartProps & { readonly containerId?: string; readonly index?: number },
  fallback?: ReactNode | ((state: { readonly text?: string }) => string),
): ReactNode {
  const handle = useBoard(component);
  const { containerId, index, children, render, tag, ...host } = props;
  const address = useMemo(() => ({
    ...(containerId === undefined ? {} : { scope: containerId }),
    ...(index === undefined ? {} : { index }),
    ...(tag === undefined ? {} : { tag }),
  }), [containerId, index, tag]);
  return usePart(
    handle,
    name,
    { ...host, children: children ?? fallback ?? null },
    render,
    containerId === undefined && index === undefined && tag === undefined ? undefined : address,
  );
}

export type SortableBoardStrictInstructionsProps = PartProps;

export function SortableBoardStrictInstructions(props: SortableBoardStrictInstructionsProps): ReactNode {
  return useBoardPart("SortableBoardStrictInstructions", "instructions", props, (state) => state.text ?? "");
}

export type SortableBoardStrictAnnouncerProps = PartProps;

/** The live region; the binding writes each announcement into it. */
export function SortableBoardStrictAnnouncer(props: SortableBoardStrictAnnouncerProps): ReactNode {
  return useBoardPart("SortableBoardStrictAnnouncer", "announcer", props);
}

export type SortableBoardStrictContainerProps = PartProps & { readonly containerId: string };

export function SortableBoardStrictContainer(props: SortableBoardStrictContainerProps): ReactNode {
  return useBoardPart("SortableBoardStrictContainer", "container", props);
}

export type SortableBoardStrictEmptyProps = PartProps & { readonly containerId: string };

/** Placeholder content for a container whose committed board is empty; renders nothing otherwise. */
export function SortableBoardStrictEmpty(props: SortableBoardStrictEmptyProps): ReactNode {
  return useBoardPart("SortableBoardStrictEmpty", "empty", props);
}

export type SortableBoardStrictHandleProps = PartProps & {
  readonly containerId: string;
  /** Position among the rows inside this container, matching the repeated primitive part. */
  readonly index: number;
};

export function SortableBoardStrictHandle(props: SortableBoardStrictHandleProps): ReactNode {
  return useBoardPart("SortableBoardStrictHandle", "handle", props);
}

export type SortableBoardStrictItemProps = PartProps & {
  readonly containerId: string;
  /** Position among the rows inside this container, matching the repeated primitive part. */
  readonly index: number;
};

export function SortableBoardStrictItem(props: SortableBoardStrictItemProps): ReactNode {
  return useBoardPart("SortableBoardStrictItem", "item", props);
}
