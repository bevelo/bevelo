/**
 * @stable
 */
import { createContext, createElement, Fragment, useContext, useMemo, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { ratingRadiosPrimitive, ratingStarScores } from "@bevelo/core";
import type {
  ChangeDetails,
  PrimitiveRatingRadiosApi,
  PrimitiveRatingRadiosOptions,
  RatingRadiosChangeReason,
  RatingValueLabel,
} from "@bevelo/core";
import { requireScope } from "./compound-helpers";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs } from "./primitive";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";

// The headless path for a rating: a radio group with one radio per star, or per
// half star.
//
// The primitive owns the score, the roving tab stop, the keyboard model, the
// previewed score a pointer draws and the native radios that submit it. This
// wrapper places the elements: the group, one item per star, and inside each
// item the radios for its scores. The star's picture is the host's content -
// `<RatingItem>` with an icon inside - and the kit's own glyph when the host
// gives none, because the kernel cannot render children.

const STAR = "★";

/** What a star's content receives: how full it is, and the rest of its state. */
export interface RatingItemState {
  /** Which star this is, counted from 0. */
  readonly index: number;
  /** How much of this star the shown score covers, 0 to 1. */
  readonly fill: number;
  /** Whether the score ends in this star. */
  readonly checked: boolean;
  /** Whether a previewed score reaches this star. */
  readonly highlighted: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly [key: string]: unknown;
}

/** The rating a controller drives. */
export type RatingApi = {
  /** The score, or null before anyone rates. */
  readonly value: number | null;
  /** The previewed score, or null. */
  readonly previewed: number | null;
  /** Sets the score as a user would; false for a score no star has. */
  setValue(value: number | null): boolean;
  /** Previews a score, or clears the preview with null. */
  preview(value: number | null): void;
  /** The score, or null. */
  getValue(): number | null;
  /** Moves focus to the star carrying the tab stop. */
  focus(): void;
};

export type RatingProps = {
  /** The score when the host controls it; null means no score yet. */
  value?: number | null | undefined;
  /** The score an uncontrolled rating starts with; a form reset returns to it. */
  defaultValue?: number | null | undefined;
  /** How many stars there are. */
  max?: number | undefined;
  /** The smallest change, as a fraction of a star: 0.5 makes half stars. */
  step?: number | undefined;
  /** The older spelling of `step: 0.5`. */
  allowHalf?: boolean | undefined;
  /** Lets a press on the checked star clear the score. */
  deselectable?: boolean | undefined;
  /** Shows the score as an image that cannot be changed. */
  readOnly?: boolean | undefined;
  /** Refuses every change, and its stars leave the tab order. */
  disabled?: boolean | undefined;
  /** Accessible name of the group. */
  label?: string | undefined;
  /** Form field name; with one, each score renders a hidden radio input. */
  name?: string | undefined;
  /** Whether the arrows wrap at the ends or stop there. */
  loop?: boolean | undefined;
  /** Names a score, for each radio and for a read-only rating. */
  getValueLabel?: RatingValueLabel | undefined;
  controller?: Controller<RatingApi> | undefined;
  /** The next score and why it changed; `details.cancel()` refuses it. */
  onChange?:
    | ((value: number | null, details: ChangeDetails<RatingRadiosChangeReason>) => void)
    | undefined;
  /** Replace the group's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** One star's content, repeated for every star. */
  children?: ReactNode;
  /** The group element (role="radiogroup", or role="img" when read-only). */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null;
  id?: string;
  className?: string;
  style?: CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The props one star takes: a part's, plus its content as a function of state. */
export type RatingItemProps = Omit<PartHostProps<RatingItemState>, "children" | "render"> & {
  children?: ReactNode | ((state: RatingItemState) => ReactNode);
  render?: RenderProp<PartElementProps<RatingItemState>, RatingItemState> | undefined;
};

type RatingHandle = HeadlessHandle<
  PrimitiveRatingRadiosOptions,
  unknown,
  PrimitiveRatingRadiosApi
>;

/** Which star a `RatingItem` is, and how its scores are spelled. */
const RatingItemContext = /* @__PURE__ */ createContext<{
  readonly handle: RatingHandle;
  readonly index: number;
  readonly step: number | undefined;
} | null>(null);

/** The primitive options for a props object, controlled names only when given. */
function ratingOptions(props: RatingProps): PrimitiveRatingRadiosOptions {
  const ariaLabel = typeof props["aria-label"] === "string" ? props["aria-label"] : undefined;
  return {
    ...(props.value === undefined ? {} : { value: props.value }),
    ...(props.defaultValue === undefined ? {} : { defaultValue: props.defaultValue }),
    max: props.max ?? 5,
    step: props.allowHalf === true ? 0.5 : (props.step ?? 1),
    deselectable: props.deselectable === true,
    disabled: props.disabled === true,
    readOnly: props.readOnly === true,
    loop: props.loop === true,
    label: props.label ?? ariaLabel ?? "",
    name: props.name ?? "",
    ...(props.getValueLabel === undefined ? {} : { getValueLabel: props.getValueLabel }),
    ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
  };
}

export function Rating(props: RatingProps): ReactElement {
  const {
    value: _value,
    defaultValue: _defaultValue,
    max: _max,
    step,
    allowHalf,
    deselectable: _deselectable,
    readOnly: _readOnly,
    disabled: _disabled,
    label: _label,
    name: _name,
    loop: _loop,
    getValueLabel: _getValueLabel,
    onChange: _onChange,
    controller,
    children,
    render,
    ref: hostRef,
    ...element
  } = props;

  const handle = usePrimitive(ratingRadiosPrimitive, ratingOptions(props));
  const kernel = handle.api as PrimitiveRatingRadiosApi;
  const rootRef = useRef<HTMLElement | null>(null);
  const ref = useMemo(() => mergeRefs(hostRef, rootRef), [hostRef]);
  const controllerApi = useMemo<RatingApi>(
    () => ({
      get value() {
        return kernel.value();
      },
      get previewed() {
        return kernel.highlighted();
      },
      setValue: (next) => kernel.setValue(next),
      preview: (next) => kernel.highlight(next),
      getValue: () => kernel.value(),
      focus: () => {
        const group = rootRef.current;
        const radio =
          group?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]') ??
          group?.querySelector<HTMLElement>('[role="radio"]');
        (radio ?? group)?.focus();
      },
    }),
    [kernel],
  );
  useControllerAttach(controller, controllerApi);

  const max = props.max ?? 5;
  const starStep = allowHalf === true ? 0.5 : step;
  const stars: ReactNode[] = [];
  for (let index = 0; index < max; index += 1) {
    stars.push(
      createElement(
        RatingItemContext.Provider,
        {
          key: "star:" + String(index),
          value: { handle: handle as unknown as RatingHandle, index, step: starStep },
        },
        children === undefined ? createElement(RatingItem, null, STAR) : children,
      ),
    );
  }

  return usePart(
    handle,
    "root",
    { ...element, ref, children: createElement(Fragment, null, ...stars) },
    render,
  ) as ReactElement;
}

Rating.displayName = "rating";

/** One star: its picture, with the radios that pick its score over it. */
export function RatingItem({ children, render, ...rest }: RatingItemProps): ReactNode {
  const item = requireScope(useContext(RatingItemContext), "RatingItem", "Rating");
  const scores = ratingStarScores(item.index, item.step);
  const radios = scores.map((score, part) =>
    createElement(RatingScore, {
      key: "score:" + String(score),
      handle: item.handle,
      index: item.index * scores.length + part,
    }),
  );
  return usePart<RatingItemState>(
    item.handle,
    "item",
    {
      ...rest,
      children: (state: RatingItemState) =>
        createElement(
          Fragment,
          null,
          typeof children === "function" ? children(state) : children,
          ...radios,
        ),
    },
    render,
    { index: item.index },
  );
}

/** One score: the radio a user presses, and the input that submits it. */
function RatingScore(props: {
  readonly handle: RatingHandle;
  readonly index: number;
}): ReactNode {
  const radio = usePart(props.handle, "radio", {}, undefined, { index: props.index });
  const input = usePart(props.handle, "input", {}, undefined, { index: props.index });
  return createElement(Fragment, null, radio, input);
}

/** Creates an imperative controller for a `Rating`. */
export function createRatingController(): Controller<RatingApi> {
  return createController<RatingApi>();
}

// The compatibility names for this entry.
export * from "./compat/rating";
