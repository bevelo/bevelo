/**
 * @stable
 */
import { Fragment, createContext, createElement, isValidElement, useContext, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithRef, ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref, RefObject } from "react";
import { nodeText } from "./compound/_helpers";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { segmentedControlPrimitive } from "@bevelo/core/primitives/segmented-control";
import type {
  PrimitiveSegmentedControlApi,
  PrimitiveSegmentedControlItem,
  PrimitiveSegmentedControlOptions,
  PrimitiveSegmentedControlState,
} from "@bevelo/core/primitives/segmented-control";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs, useIsomorphicLayoutEffect } from "./primitive";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

// The headless path for a segmented control.
//
// The primitive owns the choice (controlled and uncontrolled), the tab stop, the
// wrapping arrows that select, Home/End, the disabled skipping and the report. This
// wrapper owns every element: the group and its segment buttons. It moves DOM focus
// after the primitive has moved the tab stop, which a DOM-free kernel cannot do.
//
// `onChange` is the canonical name; the older `onValueChange` is folded by the kernel,
// so a host writes either and gets one call per gesture.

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
  /** Form field name, form id, and required flag. */
  name?: string | undefined;
  form?: string | undefined;
  required?: boolean | undefined;
  /** The segments, in render order. */
  items?: readonly PrimitiveSegmentedControlItem[] | undefined;
  children?: ReactNode;
  /** Reports a new selection. */
  onChange?: ((value: string) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: string) => void) | undefined;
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
  return usePart(handle as never, "control-item", { children: item.label }, undefined, { index });
}

const SegmentedCompoundContext = createContext<{
  readonly handle: SegmentedHandle;
  readonly indexByValue: Map<string, number>;
  readonly rootRef: RefObject<HTMLElement | null>;
  readonly activeValue: string;
  readonly orientation: "horizontal" | "vertical";
} | null>(null);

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
    out.push({
      value: val,
      label: nodeText(el.props["children"] as ReactNode) || val,
      ...(el.props["disabled"] === true ? { disabled: true } : {}),
    });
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
    name: _name,
    form: _form,
    required: _required,
    items: itemsProp,
    children,
    onChange,
    onValueChange,
    controller,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const isCompound = itemsProp === undefined && children !== undefined;
  const items = useMemo(
    () => (itemsProp !== undefined ? itemsProp : extractSegmentedItems(children)),
    [itemsProp, children],
  );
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
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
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
        },
      },
      usePart(
        handle as never,
        "root",
        { ...element, className, style, ref: mergedRootRef, children },
        render as never,
      ) as ReactElement,
    );
  }

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: items.map((item, index) =>
        createElement(SegmentedRow, { key: item.value, handle, index, item }),
      ),
    },
    render as never,
  ) as ReactElement;
}

SegmentedControl.displayName = "segmented-control";

export function SegmentedControlIndicator({
  style,
  ref,
  ...props
}: ComponentPropsWithRef<"span">): ReactNode {
  const ctx = useContext(SegmentedCompoundContext);
  const [rect, setRect] = useState<{
    readonly top: number;
    readonly left: number;
    readonly height: number;
    readonly width: number;
  } | null>(null);
  const [direction, setDirection] = useState<"none" | "left" | "right" | "up" | "down">("none");

  const spanRef = useRef<HTMLSpanElement | null>(null);
  const prevRectRef = useRef<{
    readonly top: number;
    readonly left: number;
    readonly height: number;
    readonly width: number;
  } | null>(null);
  const mergedSpanRef = useMemo(
    () => (ref ? mergeRefs(spanRef, ref as Ref<HTMLSpanElement>) : spanRef),
    [ref],
  );

  const activeValue = ctx?.activeValue ?? "";
  const orientation = ctx?.orientation ?? "horizontal";
  const rootRef = ctx?.rootRef;

  useIsomorphicLayoutEffect(() => {
    const spanEl = spanRef.current;
    const rootEl =
      spanEl?.closest<HTMLElement>('[data-slot="segmented-control"]') ??
      spanEl?.parentElement ??
      rootRef?.current ??
      null;
    if (!rootEl) return;
    let observedTarget: HTMLElement | undefined;
    const measure = () => {
      const target =
        rootEl.querySelector<HTMLElement>('[data-part="control-item"][aria-checked="true"]') ??
        (activeValue
          ? [...rootEl.querySelectorAll<HTMLElement>('[data-part="control-item"]')].find(
              (el) => el.dataset["value"] === activeValue,
            )
          : undefined);
      observedTarget = target;
      if (!target) {
        prevRectRef.current = null;
        setRect(null);
        setDirection("none");
        return;
      }
      const next = {
        top: target.offsetTop,
        left: target.offsetLeft,
        height: target.offsetHeight,
        width: target.offsetWidth,
      };
      const prev = prevRectRef.current;
      if (
        prev &&
        prev.top === next.top &&
        prev.left === next.left &&
        prev.height === next.height &&
        prev.width === next.width
      ) {
        return;
      }
      if (prev === null) {
        setDirection("none");
      } else if (orientation === "vertical") {
        setDirection(next.top > prev.top ? "down" : next.top < prev.top ? "up" : "none");
      } else {
        setDirection(next.left > prev.left ? "right" : next.left < prev.left ? "left" : "none");
      }
      prevRectRef.current = next;
      setRect(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(rootEl);
    if (observedTarget) observer.observe(observedTarget);
    return () => observer.disconnect();
  }, [rootRef, activeValue, orientation]);

  const indicatorVars: Record<string, string> = rect
    ? {
        "--segmented-control-indicator-top": `${rect.top}px`,
        "--segmented-control-indicator-left": `${rect.left}px`,
        "--segmented-control-indicator-height": `${rect.height}px`,
        "--segmented-control-indicator-width": `${rect.width}px`,
      }
    : {
        "--segmented-control-indicator-top": "0px",
        "--segmented-control-indicator-left": "0px",
        "--segmented-control-indicator-height": "0px",
        "--segmented-control-indicator-width": "0px",
      };

  return createElement("span", {
    "data-slot": "segmented-control-indicator",
    "data-part": "indicator",
    "data-orientation": orientation,
    "data-activation-direction": direction,
    "aria-hidden": "true",
    ...props,
    ref: mergedSpanRef,
    style: {
      ...(indicatorVars as unknown as CSSProperties),
      ...style,
    },
  });
}

export function SegmentedControlItem({
  value,
  disabled: _disabled,
  children,
  ...rest
}: ComponentPropsWithoutRef<"button"> & { readonly value: string; readonly disabled?: boolean | undefined }): ReactNode {
  const ctx = useContext(SegmentedCompoundContext);
  if (ctx === null) {
    return createElement("button", { type: "button", "data-part": "control-item", ...rest }, children);
  }
  const index = ctx.indexByValue.get(value) ?? 0;
  return usePart(ctx.handle as never, "control-item", { ...rest, children }, undefined, { index });
}

/** Creates an imperative controller for a `SegmentedControl`. */
export function createSegmentedControlController(): Controller<SegmentedControlApi> {
  return createController<SegmentedControlApi>();
}

export { SegmentedControlRoot, SegmentedControlControlItem, SegmentedControlControl } from "./segmented-control-parts";
export type { SegmentedControlRootProps } from "./segmented-control-parts";
