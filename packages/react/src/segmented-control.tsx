/**
 * @stable
 */
import { Fragment, createContext, createElement, isValidElement, useContext, useMemo, useRef } from "react";
import type { ComponentPropsWithRef, ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref, RefObject } from "react";
import { nodeText } from "./compound-helpers";
import { useCollection, useCollectionItem } from "./compound-registry";
import type { RegisterEntry } from "./compound-registry";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { bindSegmentedIndicator } from "@bevelo/core";
import type { ChangeDetails } from "@bevelo/core";
import { segmentedControlPrimitive } from "@bevelo/core/primitives/segmented-control";
import type {
  PrimitiveSegmentedControlApi,
  PrimitiveSegmentedControlItem,
  PrimitiveSegmentedControlOptions,
  PrimitiveSegmentedControlState,
  SegmentedControlChangeReason,
} from "@bevelo/core/primitives/segmented-control";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs, useIsomorphicLayoutEffect } from "./primitive";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

// The headless path for a segmented control.
//
// The primitive owns the choice (controlled and uncontrolled), the tab stop, the
// wrapping arrows that select, Home/End, the disabled skipping, the hidden input
// a named control submits and the report. This wrapper owns every element: the
// group, its segment buttons and the indicator, whose box the shared core
// binding measures. It moves DOM focus after the primitive has moved the tab
// stop, which a DOM-free kernel cannot do.

export type SegmentedControlApi = PrimitiveSegmentedControlApi & {
  setValue(value: string | null): void;
};

/** Props for `SegmentedControl`. */
export type SegmentedControlProps = {
  /** The selected value when controlled; leave undefined to let the control own it. */
  value?: string | null | undefined;
  /** The starting value when uncontrolled. */
  defaultValue?: string | undefined;
  disabled?: boolean | undefined;
  orientation?: "horizontal" | "vertical" | undefined;
  /** Accessible name of the group. */
  label?: string | undefined;
  /** The segments, in render order. */
  items?: readonly PrimitiveSegmentedControlItem[] | undefined;
  /** Form field name; with one, the checked value renders a hidden input. */
  name?: string | undefined;
  children?: ReactNode;
  /** The new selection and why it changed; `details.cancel()` refuses it. */
  onChange?:
    | ((value: string, details: ChangeDetails<SegmentedControlChangeReason>) => void)
    | undefined;
  controller?: Controller<SegmentedControlApi> | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the group element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The group element. */
  ref?: Ref<HTMLElement> | { current: unknown } | null | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type SegmentedHandle = HeadlessHandle<
  PrimitiveSegmentedControlOptions,
  PrimitiveSegmentedControlState,
  PrimitiveSegmentedControlApi
>;

/** One segment: the radio button the primitive describes for this index. */
function SegmentedRow(props: {
  readonly handle: SegmentedHandle;
  readonly index: number;
  readonly item: PrimitiveSegmentedControlItem;
}): ReactNode {
  const { handle, index, item } = props;
  return usePart(handle, "control-item", { children: item.label }, undefined, { index });
}

/** The hidden input a named control submits; nothing at all without a name. */
function SegmentedInput(props: { readonly handle: SegmentedHandle }): ReactNode {
  return usePart(props.handle, "input", {}, undefined);
}

const SegmentedCompoundContext = /* @__PURE__ */ createContext<{
  readonly handle: SegmentedHandle;
  readonly indexByValue: Map<string, number>;
  readonly rootRef: RefObject<HTMLElement | null>;
  readonly activeValue: string;
  readonly orientation: "horizontal" | "vertical";
  readonly register: RegisterEntry<PrimitiveSegmentedControlItem>;
} | null>(null);

function segmentEntry(value: string, children: ReactNode, disabled: unknown): PrimitiveSegmentedControlItem {
  return {
    value,
    label: nodeText(children) || value,
    ...(disabled === true ? { disabled: true } : {}),
  };
}

const NO_SEGMENTS: readonly PrimitiveSegmentedControlItem[] = [];

function extractSegmentedItems(node: ReactNode, out: PrimitiveSegmentedControlItem[] = []): PrimitiveSegmentedControlItem[] {
  if (Array.isArray(node)) {
    for (const c of node) extractSegmentedItems(c as ReactNode, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  const el = node as ReactElement<Record<string, unknown>>;
  if (el.type === Fragment) {
    extractSegmentedItems(el.props["children"] as ReactNode, out);
    return out;
  }
  if (el.type === SegmentedControlItem) {
    const val = typeof el.props["value"] === "string" ? el.props["value"] : String(out.length);
    out.push(segmentEntry(val, el.props["children"] as ReactNode, el.props["disabled"]));
    return out;
  }
  if (el.props["children"] !== undefined) extractSegmentedItems(el.props["children"] as ReactNode, out);
  return out;
}

export function SegmentedControl(props: SegmentedControlProps): ReactElement {
  const {
    value,
    defaultValue,
    disabled = false,
    orientation = "horizontal",
    label = "",
    items: itemsProp,
    name = "",
    children,
    onChange,
    controller,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const isCompound = itemsProp === undefined && children !== undefined;
  const walked = useMemo(
    () => (itemsProp !== undefined ? NO_SEGMENTS : extractSegmentedItems(children)),
    [itemsProp, children],
  );
  const collection = useCollection(walked);
  const items = itemsProp ?? collection.items;
  const indexByValue = useMemo(() => {
    const m = new Map<string, number>();
    items.forEach((it, i) => m.set(it.value, i));
    return m;
  }, [items]);

  const rootRef = useRef<HTMLElement | null>(null);
  const mergedRootRef = useMemo(
    () => (ref ? mergeRefs(rootRef, ref as Ref<HTMLElement>) : rootRef),
    [ref],
  );

  const handle = usePrimitive(segmentedControlPrimitive, {
    ...(value === undefined ? {} : { value: value ?? "" }),
    defaultValue: defaultValue ?? "",
    disabled,
    orientation,
    label,
    items,
    name,
    ...(onChange === undefined ? {} : { onChange }),
  });
  const kernel = handle.api as PrimitiveSegmentedControlApi;
  const controllerApi = useMemo<SegmentedControlApi>(
    () => ({
      ...kernel,
      setValue: (next) => kernel.select(next ?? ""),
    }),
    [kernel],
  );
  useControllerAttach(controller, controllerApi);

  if (isCompound) {
    const activeValue = handle.api.value();
    return createElement(
      SegmentedCompoundContext.Provider,
      {
        value: {
          handle: handle as unknown as SegmentedHandle,
          indexByValue,
          rootRef,
          activeValue,
          orientation,
          register: collection.register,
        },
      },
      usePart(
        handle,
        "root",
        {
          ...element,
          className,
          style,
          ref: mergedRootRef,
          children: createElement(
            Fragment,
            null,
            children,
            createElement(SegmentedInput, { handle: handle as unknown as SegmentedHandle }),
          ),
        },
        render,
      ) as ReactElement,
    );
  }

  return usePart(
    handle,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(
        Fragment,
        null,
        ...items.map((item, index) =>
          createElement(SegmentedRow, { key: item.value, handle, index, item }),
        ),
        createElement(SegmentedInput, { handle: handle as unknown as SegmentedHandle }),
      ),
    },
    render,
  ) as ReactElement;
}

SegmentedControl.displayName = "segmented-control";

/** Props for the sliding indicator. */
export type SegmentedControlIndicatorProps = ComponentPropsWithRef<"span"> & {
  /** Whether the indicator leaves the checked segment for the hovered one. */
  readonly followHover?: boolean | undefined;
};

/**
 * The sliding indicator: a decoration the shared core binding measures under
 * the segment it covers, published as `--segmented-control-indicator-top`,
 * `-left`, `-height` and `-width` for a stylesheet to place it with.
 */
export function SegmentedControlIndicator({
  followHover,
  ref,
  ...props
}: SegmentedControlIndicatorProps): ReactNode {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const mergedSpanRef = useMemo(
    () => (ref ? mergeRefs(spanRef, ref as Ref<HTMLSpanElement>) : spanRef),
    [ref],
  );

  useIsomorphicLayoutEffect(() => {
    const element = spanRef.current;
    if (element === null) return;
    return bindSegmentedIndicator(element, { followHover: followHover === true });
  }, [followHover]);

  return createElement("span", {
    "data-slot": "segmented-control-indicator",
    "data-part": "indicator",
    role: "presentation",
    "aria-hidden": "true",
    ...props,
    ref: mergedSpanRef,
  });
}

export function SegmentedControlItem({
  value,
  disabled,
  children,
  ...rest
}: ComponentPropsWithoutRef<"button"> & { readonly value: string; readonly disabled?: boolean | undefined }): ReactNode {
  const ctx = useContext(SegmentedCompoundContext);
  const itemRef = useCollectionItem(ctx?.register, segmentEntry(value, children, disabled));
  if (ctx === null) {
    return createElement("button", { type: "button", "data-part": "control-item", ...rest }, children);
  }
  const index = ctx.indexByValue.get(value);
  // An item inside a host component has no index until its registration
  // lands; a hidden marker holds its place in document order meanwhile.
  if (index === undefined) return createElement("span", { ref: itemRef, hidden: true });
  return createElement(SegmentPart, { handle: ctx.handle, index, host: { ...rest, ref: itemRef, children } });
}

/** An item part as its own component, so an item with no index yet calls no part hooks. */
function SegmentPart(props: {
  readonly handle: SegmentedHandle;
  readonly index: number;
  readonly host: Record<string, unknown>;
}): ReactNode {
  return usePart(props.handle, "control-item", props.host, undefined, { index: props.index });
}

/** Creates an imperative controller for a `SegmentedControl`. */
export function createSegmentedControlController(): Controller<SegmentedControlApi> {
  return createController<SegmentedControlApi>();
}


// The compatibility names for this entry.
export * from "./compat/segmented-control";
