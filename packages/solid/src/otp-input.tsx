// A one-time-code input, on the headless kernel — the Solid wrapper.
//
// The primitive owns the code, the roving tab stop, the sanitising, the
// distribute-a-paste rule and the completion report; Solid owns the cells. Focus
// is DOM work, so the primitive *asks*: it bumps `focusRequest` with the new
// `focusIndex`, and this wrapper's effect focuses that cell when the counter
// changes. A cell focused by the user only rewrites `focusIndex`, so the effect
// never fights the pointer.
//
// Grouping is layout over the same cells: the primitive publishes `group` and
// `separator` parts addressed by run, and this wrapper nests the cells inside the
// runs, because a slot cannot contain another slot.
//
// @stable — follows semver.

import { For, Show, createMemo, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { otpInputPrimitive } from "@ui-kit/core";
import type { OtpType } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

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
  class?: string | undefined;
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<OtpInputPartState> | undefined;
  /** The root element. */
  ref?: unknown | undefined;
} & {
  [key: `data-${string}`]: string | number | boolean | undefined;
  [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "value",
  "length",
  "disabled",
  "readOnly",
  "label",
  "name",
  "type",
  "onComplete",
  "onChange",
  "onValueChange",
  "id",
  "groupSize",
  "render",
] as const;

type Handle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** One cell: its own `usePart`, so the hook count does not follow `length`. */
function OtpCell(props: { handle: Handle; index: number }): JSX.Element {
  return usePart(props.handle, "cell", () => ({}), undefined, {
    index: props.index,
  });
}

/** One visual run of cells. */
function OtpGroup(props: {
  handle: Handle;
  index: number;
  children?: JSX.Element;
}): JSX.Element {
  return usePart(props.handle, "group", () => ({ children: props.children }), undefined, {
    index: props.index,
  });
}

/** The dash between two runs. */
function OtpSeparator(props: { handle: Handle; index: number }): JSX.Element {
  return usePart(props.handle, "separator", () => ({ children: "\u2013" }), undefined, {
    index: props.index,
  });
}

export function OtpInput(props: OtpInputProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const handle = usePrimitive(otpInputPrimitive, () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    length: local.length ?? 6,
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    label: local.label ?? "Verification code",
    name: local.name ?? "",
    type: local.type ?? "numeric",
    ...(local.onComplete === undefined ? {} : { onComplete: local.onComplete }),
    // Both names go in; the kernel folds the alias and calls it once.
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
    ...(local.id === undefined ? {} : { id: local.id }),
    groupSize: local.groupSize ?? 0,
  }));
  const state = (): OtpInputPartState => handle.state() as unknown as OtpInputPartState;

  const indices = createMemo(() =>
    Array.from({ length: state().length }, (_, index) => index),
  );
  const runs = createMemo(() => {
    const current = state();
    return current.groupSize > 0 && current.length > current.groupSize
      ? Array.from({ length: current.groups }, (_, run) => run)
      : [];
  });
  const cellsOfRun = (run: number): number[] => {
    const current = state();
    const start = run * current.groupSize;
    const end = Math.min(start + current.groupSize, current.length);
    return Array.from({ length: Math.max(0, end - start) }, (_, offset) => start + offset);
  };

  // Every part is read unconditionally; the carrier is `when`-gated on `name`.
  const carrier = usePart(handle, "input", () => ({}));
  const plainCells = (
    <For each={indices()}>{(index) => <OtpCell handle={handle as unknown as Handle} index={index} />}</For>
  );

  return usePart<OtpInputPartState>(
    handle,
    "root",
    () => ({
      ...element,
      children: (
        <>
          <Show when={runs().length > 0} fallback={plainCells}>
            <For each={runs()}>
              {(run) => (
                <>
                  <Show when={run > 0}>
                    <OtpSeparator handle={handle as unknown as Handle} index={run} />
                  </Show>
                  <OtpGroup handle={handle as unknown as Handle} index={run}>
                    <For each={cellsOfRun(run)}>
                      {(index) => (
                        <OtpCell handle={handle as unknown as Handle} index={index} />
                      )}
                    </For>
                  </OtpGroup>
                </>
              )}
            </For>
          </Show>
          {carrier}
        </>
      ),
    }),
    local.render,
  );
}
