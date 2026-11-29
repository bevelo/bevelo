// The Solid adapter for the listbox primitive.
//
// The primitive owns the option model, the selection, the active row and the
// keyboard; Solid owns every element. This is the same split React's
// ../react/src/listbox.tsx documents in full, with Solid's idioms: the component
// body runs once, so every reader is an accessor and a `<For>` re-renders the
// rows when the host's options change.
//
// Markup is the view-based component's: `div[role=listbox][data-slot=listbox]`,
// `div[role=option][data-slot=listbox-item]` per host-array position, a
// `div[role=group][data-slot=listbox-group]` for a run of consecutive rows that
// share a heading, and the optional icon/indicator spans inside a row.
//
// A row press focuses the root: the kernel has no element (plan W1-11), so the
// one gesture that moves DOM focus is the adapter's.
//
// @stable — follows semver.

import { For, createEffect, onCleanup, splitProps } from "solid-js";
import type { JSX } from "solid-js";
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
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";

/** The root's part state, as a render function sees it. */
export interface ListboxPartState {
  readonly value: string | readonly string[] | undefined;
  readonly values: readonly string[];
  readonly activeValue: string | undefined;
  readonly activeIndex: number | undefined;
  readonly multiple: boolean;
  readonly disabled: boolean;
}

/** What the `ref` receives: the primitive's api plus the root element. */
export interface ListboxHandle {
  readonly api: PrimitiveListboxApi & { focus(): void };
  readonly element: HTMLDivElement;
}

export interface ListboxProps {
  value?: string | readonly string[] | undefined;
  defaultValue?: string | readonly string[] | undefined;
  multiple?: boolean | undefined;
  disabled?: boolean | undefined;
  label?: string | undefined;
  options?: readonly ListboxOption[] | undefined;
  indicator?: boolean | undefined;
  onChange?: ValueChange | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ValueChange | undefined;
  id?: string | undefined;
  class?: string | undefined;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<ListboxPartState> | undefined;
  /** The instance: api plus the root element. */
  ref?: ((handle: ListboxHandle | null) => void) | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

type Handle = HeadlessHandle<
  PrimitiveListboxOptions,
  PrimitiveListboxState,
  PrimitiveListboxApi
>;

/** The options a host that passed none gets: one identity, not a new array. */
const EMPTY_OPTIONS: readonly ListboxOption[] = [];

const OWNED = [
  "value",
  "defaultValue",
  "multiple",
  "disabled",
  "label",
  "options",
  "indicator",
  "onChange",
  "onValueChange",
  "id",
  "render",
  "ref",
] as const;

interface RowProps {
  readonly handle: Handle;
  readonly entry: IndexedOption;
}

/** One option row; a component so its parts follow the entry it was made for. */
function ListboxRow(props: RowProps): JSX.Element {
  const option = (): ListboxOption => props.entry.option;
  const icon = usePart(
    props.handle,
    "icon",
    () => (option().icon === undefined ? {} : { children: descriptionNodes([option().icon]) }),
    undefined,
    { index: props.entry.index },
  );
  const indicator = usePart(
    props.handle,
    "indicator",
    () => ({ children: "\u2713" }),
    undefined,
    { index: props.entry.index },
  );
  return usePart(
    props.handle,
    "option",
    () => ({
      children: (
        <>
          {icon}
          {option().label}
          {indicator}
        </>
      ),
    }),
    undefined,
    { index: props.entry.index },
  );
}

interface SectionProps {
  readonly handle: Handle;
  readonly section: OptionSection;
  readonly index: number;
}

/** A group wrapper is a part too, so its role and label come from the primitive. */
function ListboxSection(props: SectionProps): JSX.Element {
  return usePart(
    props.handle,
    "group",
    () => ({
      children: (
        <For each={props.section.options}>
          {(entry) => <ListboxRow handle={props.handle} entry={entry} />}
        </For>
      ),
    }),
    undefined,
    { index: props.index },
  );
}

export function Listbox(props: ListboxProps): JSX.Element {
  const [local, _element] = splitProps(props, OWNED);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every option is tracked and a changed array reaches the primitive.
  const handle = usePrimitive(listboxPrimitive, () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    multiple: local.multiple === true,
    disabled: local.disabled === true,
    label: local.label ?? "",
    options: local.options ?? EMPTY_OPTIONS,
    indicator: local.indicator === true,
    // Both names go in; the kernel folds the alias and calls it once.
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
    ...(local.id === undefined ? {} : { id: local.id }),
  }));

  const api = handle.api;
  const state = (): ListboxPartState => handle.state() as unknown as ListboxPartState;
  const sections = (): readonly OptionSection[] => {
    // Reading the state subscribes this accessor to the instance; the api's
    // derived arrays are then read from the same state.
    state();
    return api.sections() as readonly OptionSection[];
  };
  let root: HTMLDivElement | undefined;

  createEffect(() => {
    handle.revision();
    const target = props.ref;
    if (target === undefined) {
      return;
    }
    target({
      api: { ...api, focus: () => root?.focus() },
      element: root as HTMLDivElement,
    });
    onCleanup(() => target(null));
  });

  // The rows are built inside the props accessor, so the spread reads them
  // under the instance's revision: a state change rebuilds the rows from the
  // current state instead of leaving a stale attribute on a row created once.
  const renderChildren = (): JSX.Element => (
    <For each={sections()}>
      {(section, index) =>
        section.group === undefined ? (
          <For each={section.options}>
            {(entry) => <ListboxRow handle={handle} entry={entry} />}
          </For>
        ) : (
          <ListboxSection handle={handle} section={section} index={index()} />
        )
      }
    </For>
  );

  return usePart<ListboxPartState>(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      ref: (node: HTMLDivElement | null) => {
        root = node ?? undefined;
      },
      children: renderChildren(),
    }),
    local.render,
  );
}

export { ListboxIcon, ListboxIndicator } from "./listbox-parts";
export type { ListboxRootProps } from "./listbox-parts";
