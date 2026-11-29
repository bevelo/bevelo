// A one-time-code input, on the headless kernel.
//
// The primitive owns the code, the roving tab stop, the sanitising, the
// distribute-a-paste rule and the completion report; React owns the cells. Focus
// is the one gesture the primitive cannot perform, so it *asks*: a state counter
// (`focusRequest`) bumps whenever a gesture should move the caret, and this
// wrapper focuses the cell at `focusIndex` when it changes. A cell focused by the
// user only rewrites `focusIndex`, so the effect never fights the pointer.
//
// Grouping (3 + 3, say) is layout over the same cells: the primitive publishes
// `group`/`separator` parts addressed by run, and this wrapper nests the cells
// inside the runs, because a slot cannot contain another slot.
//
// The cells are child components rather than `usePart` calls in a loop: the
// length is state, and a hook count that follows state is exactly what React
// forbids.
//
// @stable — follows semver.

import {
  createElement,
  Fragment,
  useEffect,
  useRef,
} from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { otpInputPrimitive } from "@ui-kit/core";
import type { OtpType } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";

/** The root's part state, as a render function sees it. */
interface OtpInputPartState {
  readonly value: string;
  readonly length: number;
  readonly complete: boolean;
  readonly filled: number;
  readonly focusIndex: number;
  readonly focusRequest: number;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly groups: number;
  readonly groupSize: number;
}

export type OtpInputProps = {
  /** Controlled code: a string or one character per cell. */
  value?: string | readonly string[] | undefined;
  length?: number | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Accessible name of the group. */
  label?: string | undefined;
  /** Form field name; when present a hidden input submits the code. */
  name?: string | undefined;
  type?: OtpType | undefined;
  /** Called once each time the code becomes complete. */
  onComplete?: ((value: string) => void) | undefined;
  onChange?: ((value: string) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: string) => void) | undefined;
  /** Id prefix for the cells (`${id}-cell-<index>`); none is generated. */
  id?: string | undefined;
  /** Cells per visual group; 0 renders one unbroken row. */
  groupSize?: number | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<OtpInputPartState>, OtpInputPartState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLDivElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type Handle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** One cell: its own `usePart`, so the hook count does not follow `length`. */
function OtpCell(props: { readonly handle: Handle; readonly index: number }): ReactNode {
  // The primitive's own input listener re-asserts the cell the state says when
  // a gesture is refused, so the adapter carries no write-back of its own: a
  // host-chained listener runs before the primitive's and would revert the
  // typed character before the primitive could read it.
  return usePart(props.handle, "cell", {}, undefined, {
    index: props.index,
  });
}

/** One visual run of cells. */
function OtpGroup(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly children?: ReactNode;
}): ReactNode {
  return usePart(props.handle, "group", { children: props.children }, undefined, {
    index: props.index,
  });
}

/** The dash between two runs. */
function OtpSeparator(props: { readonly handle: Handle; readonly index: number }): ReactNode {
  return usePart(props.handle, "separator", { children: "\u2013" }, undefined, {
    index: props.index,
  });
}

export function OtpInput(props: OtpInputProps): ReactNode {
  const {
    value,
    length = 6,
    disabled = false,
    readOnly = false,
    label = "Verification code",
    name = "",
    type = "numeric",
    onComplete,
    onChange,
    onValueChange,
    id,
    groupSize = 0,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const handle = usePrimitive(otpInputPrimitive, {
    ...(value === undefined ? {} : { value }),
    length,
    disabled,
    readOnly,
    label,
    name,
    type,
    ...(onComplete === undefined ? {} : { onComplete }),
    // Both names go in; the kernel folds the alias and calls it once.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(id === undefined ? {} : { id }),
    groupSize,
  });
  const state = handle.state as unknown as OtpInputPartState;
  const rootRef = useRef<HTMLDivElement | null>(null);

  // The primitive's request, carried out once the cells exist. `focusRequest`
  // is 0 until a gesture asks, so a mount never steals focus.
  useEffect(() => {
    if (state.focusRequest === 0) {
      return;
    }
    const cell = rootRef.current?.querySelector<HTMLElement>(
      `[data-index="${state.focusIndex}"]`,
    );
    cell?.focus();
  }, [state.focusRequest, state.focusIndex]);

  // Every part is read unconditionally; `when`-gated ones render null.
  const carrier = usePart(handle as never, "input", {});

  const count = state.length;
  const cells = Array.from({ length: count }, (_, index) =>
    createElement(OtpCell, { key: index, handle: handle as unknown as Handle, index }),
  );

  let content: ReactNode;
  if (state.groupSize > 0 && count > state.groupSize) {
    const runs: ReactNode[] = [];
    for (let start = 0, run = 0; start < count; start += state.groupSize, run += 1) {
      if (run > 0) {
        runs.push(
          createElement(OtpSeparator, {
            key: `separator-${run}`,
            handle: handle as unknown as Handle,
            index: run,
          }),
        );
      }
      runs.push(
        createElement(
          OtpGroup,
          { key: `group-${run}`, handle: handle as unknown as Handle, index: run },
          cells.slice(start, start + state.groupSize),
        ),
      );
    }
    content = runs;
  } else {
    content = cells;
  }

  return usePart<OtpInputPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref: mergeRefs(rootRef, ref),
      children: createElement(Fragment, null, content, carrier),
    },
    render,
  );
}

OtpInput.displayName = "otp-input";

export { OtpInputRoot, OtpInputSeparator, OtpInputGroup } from "./otp-input-parts";
export type { OtpInputRootProps } from "./otp-input-parts";
