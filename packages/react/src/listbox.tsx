/**
 * @stable
 */
import { createElement, Fragment, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { listboxPrimitive } from "@ui-kit/core";
import type {
  IndexedOption,
  ListboxOption,
  OptionSection,
  PrimitiveListboxApi,
  PrimitiveListboxOptions,
  PrimitiveListboxState,
  ValueChange,
} from "@ui-kit/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path for Listbox: the primitive owns the option model, the
// selection, the active row and the keyboard; React owns every element.
//
// Markup is the view-based component's own: `div[role=listbox][data-slot=listbox]`
// with one `div[role=option][data-slot=listbox-item]` per host-array position,
// wrapped in `div[role=group][data-slot=listbox-group]` for a run of consecutive
// rows that share a heading, with the optional icon and indicator spans inside
// the row. `onChange` and the older `onValueChange` are folded by the kernel, so
// a host writes either and gets one call per gesture.
//
// What stays here: rendering the rows (the kernel has no children — plan
// W1-14), focusing the root after a row press (the kernel has no element —
// plan W1-11), and the controller that carries the api.

/** The root's part state, as a render function sees it. */
export interface ListboxPartState {
  readonly value: string | readonly string[] | undefined;
  readonly values: readonly string[];
  readonly activeValue: string | undefined;
  readonly activeIndex: number | undefined;
  readonly multiple: boolean;
  readonly disabled: boolean;
}

/** The imperative surface: the primitive's api plus focus, which needs the root. */
export type ListboxApi = PrimitiveListboxApi & { focus(): void };

export type ListboxProps = {
  /** The host's selection. A present value makes selection controlled. */
  value?: string | readonly string[] | undefined;
  /** What is selected when the host does not control it. */
  defaultValue?: string | readonly string[] | undefined;
  multiple?: boolean | undefined;
  disabled?: boolean | undefined;
  /** Accessible name of the listbox. */
  label?: string | undefined;
  options?: readonly ListboxOption[] | undefined;
  /** Renders the selected-state indicator in each selected row. */
  indicator?: boolean | undefined;
  onChange?: ValueChange | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ValueChange | undefined;
  /** Id prefix for the option ids. */
  id?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<ListboxPartState>, ListboxPartState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`focus`, `select`, `values`, ...) while mounted. */
  controller?: Controller<ListboxApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type Handle = HeadlessHandle<PrimitiveListboxOptions, PrimitiveListboxState, PrimitiveListboxApi>;

/** The options a host that passed none gets: one identity, not a new array. */
const EMPTY_OPTIONS: readonly ListboxOption[] = [];

interface RowProps {
  readonly handle: Handle;
  readonly entry: IndexedOption;
}

/**
 * One option row. It is a component of its own because the primitive addresses a
 * repetition by index and React's hooks may not be called in a loop: each row
 * calls the icon, indicator and option parts once, in a fixed order.
 */
function ListboxRow(props: RowProps): ReactNode {
  const { handle, entry } = props;
  const option = entry.option;
  const icon = usePart(
    handle as never,
    "icon",
    option.icon === undefined ? {} : { children: descriptionNodes([option.icon]) },
    undefined,
    { index: entry.index },
  );
  const indicator = usePart(
    handle as never,
    "indicator",
    { children: "\u2713" },
    undefined,
    { index: entry.index },
  );
  return usePart(
    handle as never,
    "option",
    {
      children: createElement(Fragment, null, icon, option.label, indicator),
    },
    undefined,
    { index: entry.index },
  );
}

interface SectionProps {
  readonly handle: Handle;
  readonly section: OptionSection;
  readonly index: number;
}

/** A group wrapper is a part too, so its role and label come from the primitive. */
function ListboxSection(props: SectionProps): ReactNode {
  const { handle, section, index } = props;
  return usePart(
    handle as never,
    "group",
    {
      children: section.options.map((entry) =>
        createElement(ListboxRow, {
          key: entry.option.value,
          handle,
          entry,
        }),
      ),
    },
    undefined,
    { index },
  );
}

export function Listbox(props: ListboxProps): ReactNode {
  const {
    value,
    defaultValue,
    multiple = false,
    disabled = false,
    label = "",
    options = EMPTY_OPTIONS,
    indicator = false,
    onChange,
    onValueChange,
    id,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(listboxPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    multiple,
    disabled,
    label,
    options,
    indicator,
    // Both names go in: the kernel folds the alias and calls it once.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(id === undefined ? {} : { id }),
  });

  const api = handle.api;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const sections = api.sections() as readonly OptionSection[];
  const controllerApi = useMemo<ListboxApi>(
    () => ({ ...api, focus: () => rootRef.current?.focus() }),
    [api],
  );
  useControllerAttach(controller, controllerApi);

  const children = sections.map((section, index) =>
    section.group === undefined
      ? section.options.map((entry) =>
          createElement(ListboxRow, {
            key: entry.option.value,
            handle,
            entry,
          }),
        )
      : createElement(ListboxSection, {
          key: `section:${index}`,
          handle,
          section,
          index,
        }),
  );

  // The host's ref is the root element; the wrapper also keeps the node so a
  // row press or the controller can move focus back to the list.
  const capture = useMemo(
    () =>
      mergeRefs<HTMLDivElement>((node) => {
        rootRef.current = node;
      }, ref as Ref<HTMLDivElement> | undefined),
    [ref],
  );

  return usePart<ListboxPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref: capture,
      children: createElement(Fragment, null, children),
    },
    render,
  );
}

Listbox.displayName = "listbox";

/** A controller for a `Listbox`: its api, once the list is mounted. */
export function createListboxController(): Controller<ListboxApi> {
  return createController<ListboxApi>();
}

export { ListboxIcon, ListboxIndicator } from "./listbox-parts";
export type { ListboxRootProps } from "./listbox-parts";
