// The strict sortable composition surface on React. The host composes rows;
// React renders the parts. Every DOM effect (measurement, input, autoscroll,
// focus, timers) is `bindSortableList` from core, bound once to the root.
//
// @experimental — the shape may change in any minor release.

import { createContext, useContext, useMemo, useRef } from "react";
import type { ReactNode, Ref } from "react";
import { sortableStrictPrimitive } from "@ui-kit/core/primitives/sortable-strict";
import type {
  PrimitiveSortableStrictApi,
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictState,
} from "@ui-kit/core/primitives/sortable-strict";
import { bindSortableList } from "@ui-kit/core/bindings/sortable-list";
import type { SortableListBindingProps } from "@ui-kit/core/bindings/sortable-list";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs } from "./primitive";
import type { RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

type StrictHandle = HeadlessHandle<
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictState,
  PrimitiveSortableStrictApi
>;

const StrictSortableContext = createContext<StrictHandle | null>(null);

const OPTION_NAMES = new Set([
  "items",
  "onSortChange",
  "multiSelect",
  "selectedIds",
  "onSelectionChange",
  "announcements",
  "modifiers",
  "orientation",
  "activationDistance",
  "settleDurationMs",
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

function useStrictSortable(part: string): StrictHandle {
  const handle = useContext(StrictSortableContext);
  if (handle === null) throw new Error(part + " must be rendered inside SortableStrictRoot");
  return handle;
}

/** The strict instance inside a root, for adapter-level bridges like controllers. */
export function useStrictSortableHandle(): StrictHandle {
  return useStrictSortable("useStrictSortableHandle");
}

export type SortableStrictRootProps = Omit<PrimitiveSortableStrictOptions, "onSortChange" | "onSelectionChange"> & {
  readonly onSortChange?: ((ids: string[]) => void) | undefined;
  readonly onSelectionChange?: ((ids: string[]) => void) | undefined;
  /** Edge scrolling while a pointer drag is active. */
  readonly autoScroll?: SortableListBindingProps["autoScroll"];
  readonly children?: ReactNode;
  readonly render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  readonly tag?: string;
  readonly ref?: Ref<HTMLElement>;
  readonly [key: string]: unknown;
};

export function SortableStrictRoot(props: SortableStrictRootProps): ReactNode {
  const options: Record<string, unknown> = {};
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (key === "children" || key === "render" || key === "tag" || key === "ref" || key === "autoScroll") continue;
    if (OPTION_NAMES.has(key)) options[key] = value;
    else host[key] = value;
  }
  const handle = usePrimitive(sortableStrictPrimitive, options as PrimitiveSortableStrictOptions) as StrictHandle;
  const root = useRef<HTMLElement | null>(null);
  const binding = useRef<SortableListBindingProps>({});
  binding.current = {
    ...(props.autoScroll === undefined ? {} : { autoScroll: props.autoScroll }),
    ...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion }),
  };
  useIsomorphicLayoutEffect(() => {
    const node = root.current;
    if (node === null) return;
    return bindSortableList(node, handle.instance, () => binding.current);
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
  return <StrictSortableContext.Provider value={handle}>{rootNode}</StrictSortableContext.Provider>;
}

interface PartProps {
  readonly children?: ReactNode;
  readonly render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  readonly tag?: string;
  readonly ref?: Ref<HTMLElement>;
  readonly [key: string]: unknown;
}

function useListPart(
  component: string,
  name: string,
  props: PartProps & { readonly index?: number },
  fallback?: (state: { readonly text?: string }) => string,
): ReactNode {
  const handle = useStrictSortable(component);
  const { index, children, render, tag, ...host } = props;
  const address = useMemo(() => ({
    ...(index === undefined ? {} : { index }),
    ...(tag === undefined ? {} : { tag }),
  }), [index, tag]);
  return usePart(
    handle,
    name,
    { ...host, children: children ?? fallback ?? null },
    render,
    index === undefined && tag === undefined ? undefined : address,
  );
}

export type SortableStrictInstructionsProps = PartProps;

export function SortableStrictInstructions(props: SortableStrictInstructionsProps): ReactNode {
  return useListPart("SortableStrictInstructions", "instructions", props, (state) => state.text ?? "");
}

export type SortableStrictAnnouncerProps = PartProps;

/** The live region; the binding writes each announcement into it. */
export function SortableStrictAnnouncer(props: SortableStrictAnnouncerProps): ReactNode {
  return useListPart("SortableStrictAnnouncer", "announcer", props);
}

export type SortableStrictHandleProps = PartProps & {
  /** Position among the rows, matching the repeated primitive part. */
  readonly index: number;
};

export function SortableStrictHandle(props: SortableStrictHandleProps): ReactNode {
  return useListPart("SortableStrictHandle", "handle", props);
}

export type SortableStrictItemProps = PartProps & {
  /** Position among the rows, matching the repeated primitive part. */
  readonly index: number;
};

export function SortableStrictItem(props: SortableStrictItemProps): ReactNode {
  return useListPart("SortableStrictItem", "item", props);
}
