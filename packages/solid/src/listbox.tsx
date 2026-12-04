// The Solid adapter for the listbox primitive.
//
// The primitive owns the option model, the selection, the active row and the
// keyboard; Solid owns every element. This is the same split React's
// ../react/src/listbox.tsx documents in full, with Solid's idioms: the component
// body runs once, so every reader is an accessor and a `<For>` re-renders the
// rows when the host's options change.
//
// The markup: `div[role=listbox][data-slot=listbox]`,
// `div[role=option][data-slot=listbox-item]` per host-array position, a
// `div[role=group][data-slot=listbox-group]` for a run of consecutive rows that
// share a heading, and the optional icon/indicator spans inside a row.
//
// A row press focuses the root: the kernel has no element, so the
// one gesture that moves DOM focus is the adapter's.
//
// `item` renders a row's content from its state, `checkmark` the selected
// mark, and `groupLabel` a visible heading inside each group (hidden from
// assistive technology: the group is already named by its `aria-label`).
// `readOnly` pins the selection, `onHighlight` reports the keyboard's row and
// a `controller` receives the api with `focus`, `selectAll` and `clear`.
//
// @stable — follows semver.

import { For, Show, createEffect, onCleanup, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { listboxPrimitive } from "@bevelo/core";
import type {
  IndexedOption,
  ListboxOption,
  OptionSection,
  PrimitiveListboxApi,
  PrimitiveListboxOptions,
  PrimitiveListboxState,
  ListboxValueChange,
} from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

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

/** The imperative surface a `controller` receives: the primitive's api (`selectAll`, `clear`, ...) plus focus. */
export type ListboxApi = PrimitiveListboxApi & {
  focus(): void;
};

/** One row's state, as `item` receives it. */
export interface ListboxOptionState {
  readonly index: number;
  readonly value: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly selected: boolean;
  readonly active: boolean;
}

export interface ListboxProps {
  /** Keeps the selection: keys and presses still move focus. */
  readOnly?: boolean | undefined;
  /** Axis for arrow navigation. */
  orientation?: "horizontal" | "vertical" | undefined;
  /** Blocks the form's submission while nothing is selected. */
  required?: boolean | undefined;
  /** Whether the selection follows the keys or waits for Space and Enter. */
  activation?: "automatic" | "manual" | undefined;
  /** Whether a press on the selected option of a single list unselects it. */
  deselectable?: boolean | undefined;
  /** Whether the arrows wrap from one end to the other. Defaults to true. */
  loop?: boolean | undefined;
  /** Keeps focus on the list, which names the highlighted option through aria-activedescendant. */
  virtualFocus?: boolean | undefined;
  /** Form field name: each selected value is submitted under it. */
  name?: string | undefined;
  /** Id of a form elsewhere on the page that the list belongs to. */
  form?: string | undefined;
  /** Reports the row the keyboard moves to. */
  onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  /** Receives the api while the list is mounted. */
  controller?: Controller<ListboxApi> | undefined;
  /** Renders a row's content in place of its label. */
  item?: ((option: ListboxOption, state: ListboxOptionState) => JSX.Element) | undefined;
  /** The selected row's mark inside the indicator part. */
  checkmark?: JSX.Element | undefined;
  /** Renders a visible heading inside each group. */
  groupLabel?: ((group: string, index: number) => JSX.Element) | undefined;
  value?: string | readonly string[] | null | undefined;
  defaultValue?: string | readonly string[] | null | undefined;
  multiple?: boolean | undefined;
  disabled?: boolean | undefined;
  label?: string | undefined;
  options?: readonly ListboxOption[] | undefined;
  indicator?: boolean | undefined;
  onChange?: ListboxValueChange | undefined;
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
  "id",
  "render",
  "ref",
  "readOnly",
  "orientation",
  "required",
  "activation",
  "deselectable",
  "loop",
  "virtualFocus",
  "name",
  "form",
  "onHighlight",
  "controller",
  "item",
  "checkmark",
  "groupLabel",
] as const;

interface RowProps {
  readonly handle: Handle;
  readonly entry: IndexedOption;
  readonly local: Pick<ListboxProps, "item" | "checkmark">;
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
    () => ({ children: props.local.checkmark ?? "\u2713" }),
    undefined,
    { index: props.entry.index },
  );
  const state = (): ListboxOptionState => {
    const root = props.handle.state() as unknown as ListboxPartState;
    return {
      index: props.entry.index,
      value: option().value,
      label: option().label,
      disabled: option().disabled === true,
      selected: root.values.includes(option().value),
      active: props.handle.api.activeValue() === option().value,
    };
  };
  return usePart(
    props.handle,
    "option",
    () => ({
      children: (
        <>
          {icon}
          {props.local.item === undefined ? option().label : props.local.item(option(), state())}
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
  readonly local: Pick<ListboxProps, "item" | "checkmark" | "groupLabel">;
}

/** A group wrapper is a part too, so its role and label come from the primitive. */
function ListboxSection(props: SectionProps): JSX.Element {
  return usePart(
    props.handle,
    "group",
    () => ({
      children: (
        <>
          <Show when={props.local.groupLabel !== undefined && props.section.group !== undefined}>
            <div data-part="label" data-scope="group" aria-hidden="true">
              {props.local.groupLabel?.(props.section.group ?? "", props.index)}
            </div>
          </Show>
          <For each={props.section.options}>
            {(entry) => <ListboxRow handle={props.handle} entry={entry} local={props.local} />}
          </For>
        </>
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
    readOnly: local.readOnly === true,
    required: local.required === true,
    deselectable: local.deselectable === true,
    loop: local.loop !== false,
    virtualFocus: local.virtualFocus === true,
    ...(local.activation === undefined ? {} : { activation: local.activation }),
    ...(local.orientation === undefined ? {} : { orientation: local.orientation }),
    ...(local.name === undefined ? {} : { name: local.name }),
    ...(local.form === undefined ? {} : { form: local.form }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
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

  // The keyboard's row changes on the live channel, which does not notify
  // the render subscribers, so the report listens to both channels.
  let highlighted = api.activeValue();
  const reportHighlight = (): void => {
    const next = api.activeValue();
    if (next === highlighted) return;
    highlighted = next;
    local.onHighlight?.(next, { index: api.activeIndex() ?? -1 });
  };
  onCleanup(handle.instance.subscribe(reportHighlight));
  onCleanup(handle.instance.subscribeLive(reportHighlight));

  useControllerAttach(local.controller, {
    ...api,
    focus: () => api.requestFocus(),
  });

  createEffect(() => {
    handle.revision();
    const target = props.ref;
    if (target === undefined) {
      return;
    }
    target({
      api: { ...api, focus: () => api.requestFocus() },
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
            {(entry) => <ListboxRow handle={handle} entry={entry} local={local} />}
          </For>
        ) : (
          <ListboxSection handle={handle} section={section} index={index()} local={local} />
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

/** A controller for a `Listbox`: its api, once the list is mounted. */
export function createListboxController(): Controller<ListboxApi> {
  return createController<ListboxApi>();
}

export { ListboxIconPart, ListboxIndicatorPart } from "./listbox-parts";
export type { ListboxRootPartProps } from "./listbox-parts";
