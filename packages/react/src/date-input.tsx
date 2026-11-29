/**
 * @stable
 *
 * The date field on the headless path: the primitive owns the date, the raw text,
 * the commit rule, the arrow stepping, the derived picker name and every
 * attribute; React owns the elements and the one DOM fact the kernel cannot hold —
 * the input node `api.focus()` reaches.
 *
 * The markup is unchanged: `div[data-slot="date-input"][data-part="input"]`
 * containing the `input[type="text"]` and the disclosure button
 * (`button[data-picker-toggle]` with a decorative `▾`). The `▾` is placed here
 * because a slot carries attributes and not content.
 *
 * Host channels: `className`/`style`/`data-*`/`aria-*` land on the root, `id` on
 * the input (the element a label would name), and `ref` receives the root
 * element. The api, with `focus()` wired to the input, is attached to a
 * `controller` while the field is mounted.
 */
import { createElement, Fragment, useMemo, useRef } from "react";
import type { CSSProperties, ReactElement, Ref } from "react";
import {
  dateInputPrimitive,
  type DateInputPartState,
  type PrimitiveDateInputApi,
} from "@ui-kit/core";
import type { CivilDate } from "@ui-kit/date";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

/** The kernel api plus the one method that needs the element React owns. */
export interface DateInputApi extends PrimitiveDateInputApi {
  focus(): void;
}

export type DateInputProps = {
  /** Controlled date. When left out, the field keeps its own copy. */
  value?: CivilDate | undefined;
  /** Starting date when uncontrolled. */
  defaultValue?: CivilDate;
  /** Earliest selectable day. */
  min?: CivilDate;
  /** Latest selectable day. */
  max?: CivilDate;
  disabled?: boolean;
  readOnly?: boolean;
  /** Accessible name of the field. */
  label?: string;
  /** BCP 47 tag whose numeric field order `parseDate` uses. */
  locale?: string;
  /** What arrows step from when there is no value; never the host clock. */
  today?: CivilDate;
  /** Whether the picker button is rendered. */
  pickable?: boolean;
  /** Overrides the picker button's accessible name. */
  pickerLabel?: string;
  onChange?: (date: CivilDate | undefined) => void;
  /** Older name for `onChange`; one call per commit either way. */
  onValueChange?: (date: CivilDate | undefined) => void;
  /** Called with the raw text when a commit cannot be parsed or is out of range. */
  onInvalid?: (text: string) => void;
  /** The picker button's only job: say that a panel was requested. */
  onOpenPicker?: () => void;
  id?: string;
  className?: string;
  style?: CSSProperties;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<DateInputPartState>, DateInputPartState>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`focus`, `text`, `step`, ...) while mounted. */
  controller?: Controller<DateInputApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** A ref callback that only keeps an element of the expected kind. */
function elementRef<T extends Element>(
  holder: { current: T | null },
  matches: (node: Element) => node is T,
): (node: Element | null) => void {
  return (node) => {
    holder.current = node !== null && matches(node) ? node : null;
  };
}

export function DateInput(props: DateInputProps): ReactElement {
  const {
    value,
    defaultValue,
    min,
    max,
    disabled = false,
    readOnly = false,
    label = "Date",
    locale = "en-US",
    today,
    pickable = true,
    pickerLabel = "",
    onChange,
    onValueChange,
    onInvalid,
    onOpenPicker,
    id,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(dateInputPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(today === undefined ? {} : { today }),
    disabled,
    readOnly,
    label,
    locale,
    pickable,
    pickerLabel,
    // Both names go in: the kernel folds the alias onto its canonical name and
    // calls it once, so the host's spelling reaches the same handler.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(onInvalid === undefined ? {} : { onInvalid }),
    ...(onOpenPicker === undefined ? {} : { onOpenPicker }),
  });

  const kernel = handle.api;
  const control = useRef<HTMLInputElement | null>(null);

  // The controller api: the kernel's, plus focus, which reads the node at call
  // time so the api stays valid for the instance's lifetime.
  const controllerApi = useMemo<DateInputApi>(
    () => ({
      value: () => kernel.value(),
      text: () => kernel.text(),
      setText: (next) => kernel.setText(next),
      commit: () => kernel.commit(),
      step: (direction, weeks) => kernel.step(direction, weeks),
      openPicker: () => kernel.openPicker(),
      isInvalid: () => kernel.isInvalid(),
      focus: () => control.current?.focus(),
    }),
    [kernel],
  );
  useControllerAttach(controller, controllerApi);

  // The `▾` is component-owned content, so it is placed here: the kernel has no
  // content slot (plan W1-14).
  const icon = usePart(handle as never, "picker-icon", { children: "\u25be" });
  const picker = usePart(handle as never, "picker", { children: icon });
  const field = usePart<DateInputPartState>(handle as never, "input", {
    id,
    ref: elementRef(control, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
  });

  return usePart<DateInputPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, field, picker),
    },
    render as never,
  ) as ReactElement;
}

DateInput.displayName = "date-input";

/** A controller for a `DateInput`: its api, once the field is mounted. */
export function createDateInputController(): Controller<DateInputApi> {
  return createController<DateInputApi>();
}

export { DateInputRoot, DateInputInput } from "./date-input-parts";
export type { DateInputRootProps } from "./date-input-parts";
