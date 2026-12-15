// The strict sortable composition surface on Solid. The host composes rows;
// Solid renders the parts. Every DOM effect (measurement, input, autoscroll,
// focus, timers) is the root slot's own binding, wired by the kernel.
//
// @experimental — may change in any minor release.

import { createContext, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { sortableStrictPrimitive } from "@bevelo/core/primitives/sortable-strict";
import type {
  PrimitiveSortableStrictApi,
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictState,
  PrimitiveSortableStrictRootPartState,
} from "@bevelo/core/primitives/sortable-strict";
import type { PreviewStrategy } from "@bevelo/dnd/dom";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, HeadlessPropsSource, PartOptions } from "./headless";

type StrictHandle = HeadlessHandle<
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictState,
  PrimitiveSortableStrictApi
>;

const StrictSortableContext = createContext<StrictHandle | undefined>();

const OPTION_KEYS = [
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
] as const;

function useStrictSortable(part: string): StrictHandle {
  const handle = useContext(StrictSortableContext);
  if (handle === undefined) throw new Error(part + " must be rendered inside SortableStrictRoot");
  return handle;
}

/** The strict instance inside a root, for adapter-level bridges like controllers. */
export function useStrictSortableHandle(): StrictHandle {
  return useStrictSortable("useStrictSortableHandle");
}


// Solid's idiom passes `props.x` straight through, and a host's maybe-value is
// `T | undefined` at the type level even when the prop is absent at runtime; the
// root reads every option through the same defaults either way.
type MaybeOptions<T> = { readonly [K in keyof T]: T[K] | undefined };

export type SortableStrictRootProps = MaybeOptions<Omit<PrimitiveSortableStrictOptions<PreviewStrategy>, "onSortChange" | "onSelectionChange">> & {
  readonly onSortChange?: ((ids: string[]) => void) | undefined;
  readonly onSelectionChange?: ((ids: string[]) => void) | undefined;
  /** Edge scrolling while a pointer drag is active. */
  readonly children?: JSX.Element;
  readonly render?: HeadlessPartRender<PrimitiveSortableStrictRootPartState> | undefined;
  readonly tag?: string;
  readonly ref?: unknown;
  readonly [key: string]: unknown;
};

export function SortableStrictRoot(props: SortableStrictRootProps): JSX.Element {
  const [options, host] = splitProps(props, OPTION_KEYS);
  const handle = usePrimitive(sortableStrictPrimitive, () => ({ ...options })) as StrictHandle;
  const elementProps = (() => {
    const next = { ...(host as Record<string, unknown>) };
    for (const key of ["render", "tag", "ref"]) delete next[key];
    next["ref"] = props.ref;
    next["children"] = props.children;
    return next;
  }) as HeadlessPropsSource;

  return (
    <StrictSortableContext.Provider value={handle}>
      {usePart(handle, "root", elementProps, props.render, props.tag === undefined ? undefined : { tag: props.tag })}
    </StrictSortableContext.Provider>
  );
}

interface PartProps {
  readonly children?: JSX.Element | ((state: Record<string, unknown>) => JSX.Element);
  readonly render?: HeadlessPartRender<Record<string, unknown>> | undefined;
  readonly tag?: string;
  readonly ref?: unknown;
  readonly [key: string]: unknown;
}

function useListPart(
  component: string,
  name: string,
  props: PartProps & { readonly index?: number | undefined; readonly itemId?: string | undefined },
  fallback?: (state: { readonly text?: string }) => string,
): JSX.Element {
  const handle = useStrictSortable(component);
  const [local, host] = splitProps(props, ["children", "index", "itemId", "render", "tag"]);
  const address: PartOptions = {
    get index() {
      return local.index;
    },
    get id() {
      return local.itemId;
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
    // The fallback is a plain value read through the reactive state. Returned
    // directly it would freeze at the one invocation usePart caches; wrapped in
    // a function Solid inserts it as a dynamic child and the read stays live.
    return fallback === undefined ? null : (() => fallback(state as { readonly text?: string })) as unknown as JSX.Element;
  };
  const source = (() => ({ ...(host as Record<string, unknown>), children })) as HeadlessPropsSource;
  return usePart(handle, name, source, local.render, address);
}

export type SortableStrictInstructionsProps = PartProps;

export function SortableStrictInstructions(props: SortableStrictInstructionsProps): JSX.Element {
  return useListPart("SortableStrictInstructions", "instructions", props, (state) => state.text ?? "");
}

export type SortableStrictAnnouncerProps = PartProps;

/** The live region; the binding writes each announcement into it. */
export function SortableStrictAnnouncer(props: SortableStrictAnnouncerProps): JSX.Element {
  return useListPart("SortableStrictAnnouncer", "announcer", props);
}

/** `itemId` keeps a row's identity stable while its position changes; `index` is the positional compatibility form. */
type SortableStrictPositionProps =
  | { readonly itemId: string; readonly index?: number }
  | { readonly itemId?: undefined; readonly index: number };

export type SortableStrictHandleProps = PartProps & SortableStrictPositionProps;

export function SortableStrictHandle(props: SortableStrictHandleProps): JSX.Element {
  return useListPart("SortableStrictHandle", "handle", props);
}

export type SortableStrictItemProps = PartProps & SortableStrictPositionProps;

export function SortableStrictItem(props: SortableStrictItemProps): JSX.Element {
  return useListPart("SortableStrictItem", "item", props);
}
