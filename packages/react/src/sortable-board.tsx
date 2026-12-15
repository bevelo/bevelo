// The multi-container sortable (board) composition on React. The host
// composes containers and rows; React renders the parts. Every DOM effect
// (the drag engine, the lifted copy, autoscroll, focus) is
// the root slot's own binding, wired by the kernel.
//
// @experimental — may change in any minor release.

import {createContext, useContext, useMemo} from "react";
import type { ReactNode, Ref } from "react";
import { sortableBoardStrictPrimitive } from "@bevelo/core/primitives/sortable-board-strict";
import type {
  PrimitiveSortableBoardApi,
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardState } from "@bevelo/core/primitives/sortable-board-strict";
import type { PreviewStrategy, SettleStrategy } from "@bevelo/dnd/dom";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { RenderProp } from "./primitive";

type BoardHandle = HeadlessHandle<
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardState,
  PrimitiveSortableBoardApi
>;

const BoardContext = /* @__PURE__ */ createContext<BoardHandle | null>(null);

const OPTION_NAMES = /* @__PURE__ */ new Set([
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
]);


function useBoard(part: string): BoardHandle {
  const handle = useContext(BoardContext);
  if (handle === null) throw new Error(part + " must be rendered inside SortableBoardRoot");
  return handle;
}

function splitRootProps(props: SortableBoardRootProps): {
  options: PrimitiveSortableBoardOptions;
  host: Record<string, unknown>;
} {
  const options: Record<string, unknown> = {};
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (key === "children" || key === "render" || key === "tag" || key === "ref") continue;
    if (OPTION_NAMES.has(key)) options[key] = value;
    else host[key] = value;
  }
  return { options: options as PrimitiveSortableBoardOptions, host };
}

export type SortableBoardRootProps = Omit<PrimitiveSortableBoardOptions<PreviewStrategy>, "onBoardChange" | "onSelectionChange"> & {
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
  readonly children?: ReactNode | ((state: Record<string, unknown>) => ReactNode);
  readonly render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  readonly tag?: string;
  readonly ref?: Ref<HTMLElement>;
  readonly [key: string]: unknown;
};

export function SortableBoardRoot(props: SortableBoardRootProps): ReactNode {
  const { options, host } = splitRootProps(props);
  const handle = usePrimitive(sortableBoardStrictPrimitive, options) as BoardHandle;
  const rootNode = usePart(
    handle,
    "root",
    {
      ...host,
      ref: props.ref,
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
  props: PartProps & { readonly containerId?: string | undefined; readonly index?: number | undefined; readonly itemId?: string | undefined },
  fallback?: ReactNode | ((state: { readonly text?: string }) => string),
): ReactNode {
  const handle = useBoard(component);
  const { containerId, index, itemId, children, render, tag, ...host } = props;
  const address = useMemo(() => ({
    ...(containerId === undefined ? {} : { scope: containerId }),
    ...(index === undefined ? {} : { index }),
    ...(itemId === undefined ? {} : { id: itemId }),
    ...(tag === undefined ? {} : { tag }),
  }), [containerId, index, itemId, tag]);
  return usePart(
    handle,
    name,
    { ...host, children: children ?? fallback ?? null },
    render,
    containerId === undefined && index === undefined && itemId === undefined && tag === undefined ? undefined : address,
  );
}

export type SortableBoardInstructionsProps = PartProps;

export function SortableBoardInstructions(props: SortableBoardInstructionsProps): ReactNode {
  return useBoardPart("SortableBoardInstructions", "instructions", props, (state) => state.text ?? "");
}

export type SortableBoardAnnouncerProps = PartProps;

/** The live region; the binding writes each announcement into it. */
export function SortableBoardAnnouncer(props: SortableBoardAnnouncerProps): ReactNode {
  return useBoardPart("SortableBoardAnnouncer", "announcer", props);
}

export type SortableBoardContainerProps = PartProps & { readonly containerId: string };

export function SortableBoardContainer(props: SortableBoardContainerProps): ReactNode {
  return useBoardPart("SortableBoardContainer", "container", props);
}

export type SortableBoardEmptyProps = PartProps & { readonly containerId: string };

/** Placeholder content for a container whose committed board is empty; renders nothing otherwise. */
export function SortableBoardEmpty(props: SortableBoardEmptyProps): ReactNode {
  return useBoardPart("SortableBoardEmpty", "empty", props);
}

/** `itemId` keeps a card's identity stable while its position or container changes; `index` is the positional compatibility form. */
type SortableBoardPositionProps =
  | { readonly itemId: string; readonly index?: number }
  | { readonly itemId?: undefined; readonly index: number };

export type SortableBoardHandleProps = PartProps & { readonly containerId: string } & SortableBoardPositionProps;

export function SortableBoardHandle(props: SortableBoardHandleProps): ReactNode {
  return useBoardPart("SortableBoardHandle", "handle", props);
}

export type SortableBoardItemProps = PartProps & { readonly containerId: string } & SortableBoardPositionProps;

export function SortableBoardItem(props: SortableBoardItemProps): ReactNode {
  return useBoardPart("SortableBoardItem", "item", props);
}
