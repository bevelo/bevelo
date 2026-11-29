// The Solid adapter for the combobox primitive.
//
// The primitive owns the query, the selection, the filter, the create row, the
// open transitions and every attribute; Solid owns every element, the portal, the
// position binding, the dismissals and focus. This is the same split React's
// ../react/src/combobox.tsx documents in full, with Solid's idioms:
//
// - The component body runs once, so the option lists and the create text are
//   accessors that read the root state before asking the api.
// - Element refs are signals (`panel`, `input`), so the DOM effect re-runs when
//   the portalled panel mounts.
// - `focusToken` says when a gesture would have called `.focus()`.
//
// Markup is the view-based component's: `div[data-slot=combobox]` with the
// optional value icon and visible label, the input, the optional trigger and clear
// buttons, and a portalled panel holding the listbox, the groups, the create row,
// the empty status and the polite status region.
//
// @stable — follows semver.

import { For, createEffect, onCleanup, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { comboboxPrimitive } from "@ui-kit/core";
import type {
  ChangeDetails,
  IndexedOption,
  ListboxOption,
  OptionSection,
  PrimitiveComboboxApi,
  PrimitiveComboboxOptions,
  PrimitiveComboboxState,
  PrimitiveComboboxValueChange,
} from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";

/** The root's part state, as a render function sees it. */
export interface ComboboxPartState {
  readonly open: boolean;
  readonly requestedOpen: boolean;
  readonly value: string | undefined;
  readonly text: string;
  readonly focusToken: number;
  readonly activeValue: string | undefined;
  readonly activeIndex: number | undefined;
  readonly disabled: boolean;
}

/** What the `ref` receives: the primitive's api plus the root element. */
export interface ComboboxHandle {
  readonly api: PrimitiveComboboxApi & { focus(): void };
  readonly element: HTMLDivElement;
}

export interface ComboboxProps {
  value?: string | undefined;
  defaultValue?: string | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  inputValue?: string | undefined;
  disabled?: boolean | undefined;
  label?: string | undefined;
  showLabel?: boolean | undefined;
  trigger?: boolean | undefined;
  clearable?: boolean | undefined;
  create?: boolean | undefined;
  onCreate?: ((value: string) => void) | undefined;
  indicator?: boolean | undefined;
  status?: string | undefined;
  valueIcon?: boolean | undefined;
  name?: string | undefined;
  form?: string | undefined;
  required?: boolean | undefined;
  options?: readonly ListboxOption[] | undefined;
  filter?: ((option: ListboxOption, query: string) => boolean) | undefined;
  onChange?:
    | ((value: string | undefined, details: ChangeDetails<string>) => void)
    | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?:
    | ((value: string | undefined, details: ChangeDetails<string>) => void)
    | undefined;
  onInput?: PrimitiveComboboxValueChange | undefined;
  /** Older name for `onInput`; folded by the kernel, one call per gesture. */
  onInputChange?: PrimitiveComboboxValueChange | undefined;
  onOpenChange?:
    | ((open: boolean, details: ChangeDetails<string>) => void)
    | undefined;
  id?: string | undefined;
  class?: string | undefined;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<ComboboxPartState> | undefined;
  /** The instance: api plus the root element. */
  ref?: ((handle: ComboboxHandle | null) => void) | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

type Handle = HeadlessHandle<
  PrimitiveComboboxOptions,
  PrimitiveComboboxState,
  PrimitiveComboboxApi
>;

/** The options a host that passed none gets: one identity, not a new array. */
const EMPTY_OPTIONS: readonly ListboxOption[] = [];

const OWNED = [
  "value",
  "defaultValue",
  "open",
  "defaultOpen",
  "inputValue",
  "disabled",
  "label",
  "showLabel",
  "trigger",
  "clearable",
  "create",
  "onCreate",
  "indicator",
  "status",
  "valueIcon",
  "name",
  "form",
  "required",
  "options",
  "filter",
  "onChange",
  "onValueChange",
  "onInput",
  "onInputChange",
  "onOpenChange",
  "id",
  "render",
  "ref",
] as const;

/** Where the panel sits before the engine writes a transform. */
const PANEL_STYLE = { position: "fixed", left: "0", top: "0" } as const;

interface RowProps {
  readonly handle: Handle;
  readonly entry: IndexedOption;
}

/** One option row. */
function ComboboxOptionRow(props: RowProps): JSX.Element {
  const option = (): ListboxOption => props.entry.option;
  const icon = usePart(
    props.handle,
    "icon",
    () => (option().icon === undefined ? {} : { children: descriptionNodes([option().icon]) }),
    undefined,
    { index: props.entry.index, scope: "item" },
  );
  const label = usePart(
    props.handle,
    "label",
    () => ({ children: option().label }),
    undefined,
    { index: props.entry.index, scope: "item" },
  );
  const indicator = usePart(
    props.handle,
    "indicator",
    () => ({ children: "\u2713" }),
    undefined,
    { index: props.entry.index, scope: "item" },
  );
  return usePart(
    props.handle,
    "option",
    () => ({ children: <>{icon}{label}{indicator}</> }),
    undefined,
    { index: props.entry.index },
  );
}

interface SectionProps {
  readonly handle: Handle;
  readonly section: OptionSection;
  readonly index: number;
}

/** A labelled group of rows. */
function ComboboxGroup(props: SectionProps): JSX.Element {
  const label = usePart(
    props.handle,
    "label",
    () => ({ children: props.section.group }),
    undefined,
    { index: props.index, scope: "group" },
  );
  return usePart(
    props.handle,
    "group",
    () => ({
      children: (
        <>
          {label}
          <For each={props.section.options}>
            {(entry) => <ComboboxOptionRow handle={props.handle} entry={entry} />}
          </For>
        </>
      ),
    }),
    undefined,
    { index: props.index },
  );
}

export function Combobox(props: ComboboxProps): JSX.Element {
  const [local, _element] = splitProps(props, OWNED);

  const handle = usePrimitive(comboboxPrimitive, () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    ...(local.open === undefined ? {} : { open: local.open }),
    ...(local.defaultOpen === undefined ? {} : { defaultOpen: local.defaultOpen }),
    ...(local.inputValue === undefined ? {} : { inputValue: local.inputValue }),
    disabled: local.disabled === true,
    label: local.label ?? "",
    showLabel: local.showLabel === true,
    trigger: local.trigger === true,
    clearable: local.clearable === true,
    create: local.create === true,
    ...(local.onCreate === undefined ? {} : { onCreate: local.onCreate }),
    indicator: local.indicator === true,
    ...(local.status === undefined ? {} : { status: local.status }),
    valueIcon: local.valueIcon === true,
    ...(local.name === undefined ? {} : { name: local.name }),
    ...(local.form === undefined ? {} : { form: local.form }),
    required: local.required === true,
    options: local.options ?? EMPTY_OPTIONS,
    ...(local.filter === undefined ? {} : { filter: local.filter }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
    ...(local.onInput === undefined ? {} : { onInput: local.onInput }),
    ...(local.onInputChange === undefined ? {} : { onInputChange: local.onInputChange }),
    ...(local.onOpenChange === undefined ? {} : { onOpenChange: local.onOpenChange }),
    ...(local.id === undefined ? {} : { id: local.id }),
  }));

  const api = handle.api;
  const state = (): ComboboxPartState => handle.state() as unknown as ComboboxPartState;
  const sections = (): readonly OptionSection[] => {
    state();
    return api.sections() as readonly OptionSection[];
  };
  const createText = (): string => {
    state();
    return api.createText();
  };
  const selectedOption = (): ListboxOption | undefined => {
    const value = state().value;
    return value === undefined
      ? undefined
      : (local.options ?? []).find((option) => option.value === value);
  };

  let inputNode: HTMLInputElement | undefined;
  let root: HTMLDivElement | undefined;

  createEffect(() => {
    handle.revision();
    const target = props.ref;
    if (target === undefined) {
      return;
    }
    target({
      api: { ...api, focus: () => inputNode?.focus() },
      element: root as HTMLDivElement,
    });
    onCleanup(() => target(null));
  });

  // Every part is read unconditionally; `when`-gated parts render nothing.
  const valueIconPart = usePart(
    handle,
    "icon",
    () =>
      selectedOption()?.icon === undefined
        ? {}
        : { children: descriptionNodes([selectedOption()!.icon]) },
    undefined,
    { scope: "value" },
  );
  const labelPart = usePart(
    handle,
    "label",
    () => ({ children: local.label ?? "" }),
    undefined,
  );
  const inputPart = usePart(
    handle,
    "input",
    () => ({
      ref: (node: HTMLInputElement | null) => {
        inputNode = node ?? undefined;
      },
    }),
    undefined,
  );
  const triggerPart = usePart(
    handle,
    "trigger",
    () => ({
      children: <span aria-hidden="true">\u25be</span>,
    }),
    undefined,
  );
  const clearPart = usePart(handle, "clear", () => ({ children: "\u00d7" }), undefined);
  const carrier = usePart(handle, "carrier", () => ({}), undefined);

  const createRow = usePart(
    handle,
    "create",
    () => ({ children: `Create \u201c${createText()}\u201d` }),
    undefined,
  );
  const empty = usePart(handle, "empty", () => ({ children: "No results" }), undefined);
  const statusRegion = usePart(
    handle,
    "status",
    () => ({ children: local.status }),
    undefined,
  );

  const list = usePart(
    handle,
    "list",
    () => ({
      children: (
        <>
          <For each={sections()}>
            {(section, index) =>
              section.group === undefined ? (
                <For each={section.options}>
                  {(entry) => <ComboboxOptionRow handle={handle} entry={entry} />}
                </For>
              ) : (
                <ComboboxGroup handle={handle} section={section} index={index()} />
              )
            }
          </For>
          {createRow}
        </>
      ),
    }),
    undefined,
  );

  const content = usePart(
    handle,
    "content",
    () => ({
      style: PANEL_STYLE,
      children: (
        <>
          {list}
          {empty}
          {statusRegion}
        </>
      ),
    }),
    undefined,
    { portal: true },
  );

  return usePart<ComboboxPartState>(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      ref: (node: HTMLDivElement | null) => {
        root = node ?? undefined;
      },
      children: (
        <>
          {valueIconPart}
          {labelPart}
          {inputPart}
          {triggerPart}
          {clearPart}
          {content}
          {carrier}
        </>
      ),
    }),
    local.render,
  );
}

export {
  ComboboxRoot,
  ComboboxCreate,
  ComboboxIcon,
  ComboboxLabel,
  ComboboxIndicator,
  ComboboxStatus,
  ComboboxTrigger,
  ComboboxClear,
} from "./combobox-parts";
export type { ComboboxRootProps } from "./combobox-parts";
