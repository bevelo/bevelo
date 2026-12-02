/**
 * @stable
 */
import { Children, cloneElement, createContext, Fragment, createElement, isValidElement, useContext, useId, useMemo, useRef } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { ratingPrimitive } from "@bevelo/core/primitives/rating";
import type { PrimitiveRatingApi, PrimitiveRatingOptions } from "@bevelo/core/primitives/rating";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs } from "./primitive";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import { useCollection, useCollectionItem } from "./compound-registry";
import type { CollectionEntry, RegisterEntry } from "./compound-registry";

const NO_ENTRIES: readonly CollectionEntry[] = [];

// The headless path for a rating.
//
// The primitive owns the value (a hybrid: a host write takes over the next
// render, a click writes the primitive's copy), the star states, the half-star
// grid, the keyboard model and the pointer preview. This wrapper places the
// root, one star per star and the hidden form carrier.
//
// The star glyph is the component's own content, which the kernel cannot render
// (it has no children): the wrapper puts it inside each star part. The star's
// tag follows the mode — a button around it normally, a span when `readOnly`,
// because the slider already announces the value and a read-only star is only
// its picture.

const STAR = "\u2605";

export type RatingApi = {
  readonly value: number;
  readonly previewed: number | null;
  setValue(value: number | null): void;
  preview(index: number | null): void;
  getValue(): number;
  focus(): void;
};

export type RatingProps = {
  /** The current value; 0 or null means unrated. */
  value?: number | null;
  /** Initial value when uncontrolled. */
  defaultValue?: number;
  max?: number;
  /** Shows the value but refuses every change. */
  readOnly?: boolean;
  /** Refuses every change and leaves the tab order. */
  disabled?: boolean;
  allowHalf?: boolean;
  /** Optional step size; 0.5 enables half-star rating. */
  step?: number;
  /** Accessible name of the slider. */
  label?: string;
  /** Form field name; when present a hidden input submits the rating. */
  name?: string;
  controller?: Controller<RatingApi> | undefined;
  /** The new value, after the component accepted it. */
  onChange?: ((value: number) => void) | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  children?: ReactNode;
  /** The root element (role="slider"). */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null;
  id?: string;
  className?: string;
  style?: CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type RatingHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** The primitive options for a props object, controlled names only when given. */
function ratingOptions(props: RatingProps): Partial<PrimitiveRatingOptions> {
  const ariaLabel = typeof props["aria-label"] === "string" ? props["aria-label"] : undefined;
  return {
    value: props.value ?? props.defaultValue ?? 0,
    max: props.max ?? 5,
    readOnly: props.readOnly === true,
    disabled: props.disabled === true,
    allowHalf: props.allowHalf === true || props.step === 0.5,
    label: props.label ?? ariaLabel ?? "Rating",
    name: props.name ?? "",
    ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
  };
}

/** One star: the button (or the picture, when read-only) and its glyph. */
function RatingStarNode(props: {
  readonly handle: RatingHandle;
  readonly index: number;
  readonly readOnly: boolean;
}): ReactNode {
  return usePart(
    props.handle,
    "star",
    { children: STAR },
    undefined,
    props.readOnly ? { index: props.index, tag: "span" } : { index: props.index },
  );
}

const RatingCompoundContext = createContext<{
  readonly handle: RatingHandle;
  readonly readOnly: boolean;
  /** Stars without a value that the root could not number: their index, by document order. */
  readonly unnumbered: ReadonlyMap<string, number>;
  readonly register: RegisterEntry<CollectionEntry>;
} | null>(null);

/** The stars the root numbers itself, and how many. */
function normalizeRatingChildren(children: ReactNode, max: number): { readonly nodes: ReactNode; readonly count: number } {
  const items = Children.toArray(children);
  if (items.length === 1 && isValidElement(items[0]) && items[0].type === RatingItem) {
    const itemProps = items[0].props as { readonly value?: number };
    if (itemProps.value === undefined) {
      const nodes = Array.from({ length: max }, (_, index) =>
        cloneElement(items[0] as ReactElement<{ value?: number }>, {
          key: `star:${index}`,
          value: index + 1,
        }),
      );
      return { nodes, count: max };
    }
  }
  let autoIndex = 0;
  const nodes = Children.map(children, (child) => {
    if (!isValidElement(child) || child.type !== RatingItem) {
      return child;
    }
    const current = child.props as { readonly value?: number };
    const nextValue = current.value ?? autoIndex + 1;
    autoIndex += 1;
    return current.value === undefined
      ? cloneElement(child as ReactElement<{ value?: number }>, { value: nextValue })
      : child;
  });
  return { nodes, count: autoIndex };
}

export function Rating(props: RatingProps): ReactElement {
  const {
    value: _value,
    defaultValue: _defaultValue,
    max: _max,
    readOnly: _readOnly,
    disabled: _disabled,
    allowHalf: _allowHalf,
    step: _step,
    label: _label,
    name: _name,
    onChange: _onChange,
    controller,
    children,
    render,
    ref: hostRef,
    ...element
  } = props;

  const handle = usePrimitive(ratingPrimitive, ratingOptions(props));
  const kernel = handle.api as PrimitiveRatingApi;
  const rootRef = useRef<HTMLElement | null>(null);
  const ref = useMemo(() => mergeRefs(hostRef, rootRef), [hostRef]);
  const controllerApi = useMemo<RatingApi>(
    () => ({
      get value() {
        return kernel.value;
      },
      get previewed() {
        return kernel.previewed;
      },
      setValue: (next) => kernel.setValue(next ?? 0),
      preview: (index) => kernel.preview(index),
      getValue: () => kernel.value,
      focus: () => rootRef.current?.focus(),
    }),
    [kernel],
  );
  useControllerAttach(controller, controllerApi);
  const state = handle.state as {
    readonly max: number;
    readonly readOnly: boolean;
  };
  const input = usePart(handle, "input");
  const normalized = useMemo(
    () => (children === undefined ? undefined : normalizeRatingChildren(children, state.max)),
    [children, state.max],
  );
  // A star inside a host component is out of the numbering above; it registers
  // and takes the next index in document order.
  const unnumberedStars = useCollection(NO_ENTRIES);
  const numbered = normalized?.count ?? 0;
  const unnumbered = useMemo(
    () => new Map(unnumberedStars.items.map((entry, position) => [entry.value, numbered + position])),
    [unnumberedStars.items, numbered],
  );

  if (normalized !== undefined) {
    const resolvedChildren = normalized.nodes;
    return createElement(
      RatingCompoundContext.Provider,
      {
        value: {
          handle: handle as unknown as RatingHandle,
          readOnly: state.readOnly === true,
          unnumbered,
          register: unnumberedStars.register,
        },
      },
      usePart(
        handle,
        "root",
        {
          ...element,
          ref,
          children: createElement(Fragment, null, resolvedChildren, input),
        },
        render as never,
      ) as ReactElement,
    );
  }

  const stars: ReactNode[] = [];
  for (let index = 0; index < state.max; index += 1) {
    stars.push(
      createElement(RatingStarNode, {
        key: "star:" + index,
        handle: handle as unknown as RatingHandle,
        index,
        readOnly: state.readOnly === true,
      }),
    );
  }

  return usePart(
    handle,
    "root",
    {
      ...element,
      ref,
      children: createElement(Fragment, null, ...stars, input),
    },
    render as never,
  ) as ReactElement;
}

Rating.displayName = "rating";

export function RatingItem({
  value,
  render,
  children,
  ...rest
}: ComponentPropsWithoutRef<"button"> & {
  readonly value?: number;
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
}): ReactNode {
  const ctx = useContext(RatingCompoundContext);
  const id = useId();
  const starRef = useCollectionItem(value === undefined ? ctx?.register : undefined, { value: id });
  const position = ctx?.unnumbered.get(id);
  if (ctx !== null && value === undefined && position === undefined) {
    return createElement("span", { ref: starRef, hidden: true });
  }
  const index = value === undefined ? (position ?? 0) : Math.max(0, value - 1);
  if (ctx === null) {
    return createElement("button", { type: "button", "data-part": "star", ...rest }, children ?? STAR);
  }
  return createElement(StarPart, {
    handle: ctx.handle,
    host: { ...rest, ref: starRef, children: children ?? STAR },
    render,
    address: ctx.readOnly ? { index, tag: "span" } : { index },
  });
}

/** A star part as its own component, so a star with no index yet calls no part hooks. */
function StarPart(props: {
  readonly handle: RatingHandle;
  readonly host: Record<string, unknown>;
  readonly render: unknown;
  readonly address: { readonly index: number; readonly tag?: string };
}): ReactNode {
  return usePart(props.handle, "star", props.host, props.render as never, props.address);
}

/** Creates an imperative controller for a `Rating`. */
export function createRatingController(): Controller<RatingApi> {
  return createController<RatingApi>();
}

