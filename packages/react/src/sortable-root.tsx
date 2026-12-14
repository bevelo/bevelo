// The sortable list composition on React. The host composes rows;
// React renders the parts. Every DOM effect (measurement, input, autoscroll,
// focus, timers) is the root slot's own binding, wired by the kernel.
//
// @experimental — may change in any minor release.

import { createContext, useContext, useMemo } from "react";
import type { ReactNode, Ref } from "react";
import { sortableStrictPrimitive } from "@bevelo/core/primitives/sortable-strict";
import type {
  PrimitiveSortableStrictApi,
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictState,
} from "@bevelo/core/primitives/sortable-strict";
import type { PreviewStrategy } from "@bevelo/dnd/dom";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

type SortableInstance = HeadlessHandle<
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictState,
  PrimitiveSortableStrictApi
>;

const SortableContext = /* @__PURE__ */ createContext<SortableInstance | null>(null);

const OPTION_NAMES = /* @__PURE__ */ new Set([
  "autoScroll",
  "items",
  "onSortChange",
  "onSortCommit",
  "multiSelect",
  "selectedIds",
  "onSelectionChange",
  "announcements",
  "itemLabel",
  "disabledIds",
  "hysteresis",
  "hitPoint",
  "hitSlop",
  "preview",
  "orientation",
  "activationDistance",
  "settleDurationMs",
  "patienceMs",
  "activationDelayMs",
  "activationDelayTolerance",
  "handleOnly",
  "animateGaps",
  "gapDurationMs",
  "reducedMotion",
  "disabled",
  "label",
  "id",
  "idSeed",
  "keyboardInstructions",
]);

function useSortableContext(part: string): SortableInstance {
  const handle = useContext(SortableContext);
  if (handle === null) throw new Error(part + " must be rendered inside SortableRoot");
  return handle;
}

/** The sortable instance inside a root, for adapter-level bridges like controllers. */
export function useSortableHandle(): SortableInstance {
  return useSortableContext("useSortableHandle");
}

export type SortableRootProps<State = Record<string, unknown>> = Omit<
  PrimitiveSortableStrictOptions<PreviewStrategy>,
  "onSortChange" | "onSelectionChange"
> & {
  readonly onSortChange?: ((ids: string[]) => void) | undefined;
  readonly onSelectionChange?: ((ids: string[]) => void) | undefined;
  readonly children?: ReactNode;
  readonly render?: RenderProp<PartElementProps<State>, State> | undefined;
  readonly tag?: string;
  readonly ref?: Ref<HTMLElement>;
  readonly [key: string]: unknown;
};

export function SortableRoot<State = Record<string, unknown>>(props: SortableRootProps<State>): ReactNode {
  const options: Record<string, unknown> = {};
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (key === "children" || key === "render" || key === "tag" || key === "ref") continue;
    if (OPTION_NAMES.has(key)) options[key] = value;
    else host[key] = value;
  }
  const handle = usePrimitive(sortableStrictPrimitive, options as PrimitiveSortableStrictOptions) as SortableInstance;

  const rootNode = usePart<State>(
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
  return <SortableContext.Provider value={handle}>{rootNode}</SortableContext.Provider>;
}

interface PartProps<State = Record<string, unknown>> {
  readonly children?: ReactNode | ((state: State) => ReactNode);
  readonly render?: RenderProp<PartElementProps<State>, State>;
  readonly tag?: string;
  readonly ref?: Ref<HTMLElement>;
  readonly [key: string]: unknown;
}

function useListPart<State = Record<string, unknown>>(
  component: string,
  name: string,
  props: PartProps<State> & { readonly index?: number | undefined; readonly itemId?: string | undefined },
  fallback?: ((state: State) => ReactNode) | undefined,
): ReactNode {
  const handle = useSortableContext(component);
  const { index, itemId, children, render, tag, ...host } = props;
  const address = useMemo(() => ({
    ...(index === undefined ? {} : { index }),
    ...(itemId === undefined ? {} : { id: itemId }),
    ...(tag === undefined ? {} : { tag }),
  }), [index, itemId, tag]);
  return usePart<State>(
    handle,
    name,
    { ...host, children: children ?? fallback ?? null },
    render,
    index === undefined && itemId === undefined && tag === undefined ? undefined : address,
  );
}

export type SortableInstructionsProps = PartProps<{ readonly text?: string }>;

export function SortableInstructions(props: SortableInstructionsProps): ReactNode {
  return useListPart("SortableInstructions", "instructions", props, (state) => state.text ?? "");
}

export type SortableAnnouncerProps = PartProps;

/** The live region; the binding writes each announcement into it. */
export function SortableAnnouncer(props: SortableAnnouncerProps): ReactNode {
  return useListPart("SortableAnnouncer", "announcer", props);
}

/** `itemId` keeps a row's identity stable while its position changes; `index` is the positional compatibility form. */
type SortablePositionProps =
  | { readonly itemId: string; readonly index?: number }
  | { readonly itemId?: undefined; readonly index: number };

export type SortableHandleProps = PartProps<Record<string, unknown>> & SortablePositionProps;

export function SortableHandle(props: SortableHandleProps): ReactNode {
  return useListPart("SortableHandle", "handle", props);
}

export type SortableItemProps<State = Record<string, unknown>> = PartProps<State> & SortablePositionProps;

export function SortableItem<State = Record<string, unknown>>(props: SortableItemProps<State>): ReactNode {
  return useListPart<State>("SortableItem", "item", props);
}
