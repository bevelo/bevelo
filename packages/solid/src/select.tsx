// The Solid adapter for the select primitive.
//
// The primitive owns the trigger's state, the panel's transitions, the option
// model, the ids and every attribute; Solid owns every element, the portal, the
// position binding, the dismissals and focus. This is the same split React's
// ../react/src/select.tsx documents in full, with Solid's idioms:
//
// - The component body runs once, so the option lists are accessors. `sections()`
//   reads the root state first, which subscribes it to the instance, and only
//   then asks the api for the derived rows.
// - Element refs are signals (`panel`, `trigger`, `search`), so the DOM effect
//   re-runs when the portalled panel mounts and when the trigger is around.
// - `focusToken` from the primitive's state says when a gesture would have called
//   `.focus()`; an effect compares it with the last one it saw.
//
// Markup is the view-based component's: `div[data-slot=select]`, the trigger
// (`data-part=button`), the value span, the optional value icon and clear button,
// and a portalled panel (`data-slot=select-content`) with the search field, the
// listbox, the select-all row, the groups and the status region.
//
// @stable — follows semver.

import {
  For,
  createEffect,
  onCleanup,
  splitProps,
} from "solid-js";
import type { JSX } from "solid-js";
import { selectPrimitive } from "@bevelo/core";
import type {
  IndexedOption,
  ListboxOption,
  OptionSection,
  Placement,
  PrimitiveSelectApi,
  PrimitiveSelectOptions,
  PrimitiveSelectState,
  PrimitiveSelectValueChange,
} from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";

/** The root's part state, as a render function sees it. */
export interface SelectPartState {
  readonly open: boolean;
  readonly requestedOpen: boolean;
  readonly value: string | readonly string[] | null | undefined;
  readonly values: readonly string[];
  readonly activeValue: string | undefined;
  readonly activeIndex: number | undefined;
  readonly query: string;
  readonly text: string;
  readonly focusToken: number;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly invalid: boolean;
  readonly multiple: boolean;
}

/** What the `ref` receives: the primitive's api plus the root element. */
export interface SelectHandle {
  readonly api: PrimitiveSelectApi & { focus(): void };
  readonly element: HTMLDivElement;
}

export interface SelectProps {
  value?: string | readonly string[] | null | undefined;
  defaultValue?: string | readonly string[] | undefined;
  multiple?: boolean | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  invalid?: boolean | undefined;
  label?: string | undefined;
  options?: readonly ListboxOption[] | undefined;
  placeholder?: string | undefined;
  clearable?: boolean | undefined;
  searchable?: boolean | undefined;
  selectAll?: boolean | undefined;
  status?: string | undefined;
  indicator?: boolean | undefined;
  valueIcon?: boolean | undefined;
  name?: string | undefined;
  form?: string | undefined;
  required?: boolean | undefined;
  placement?: Placement | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onChange?: PrimitiveSelectValueChange | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: PrimitiveSelectValueChange | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  onClear?: (() => void) | undefined;
  id?: string | undefined;
  class?: string | undefined;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<SelectPartState> | undefined;
  /** The instance: api plus the root element. */
  ref?: ((handle: SelectHandle | null) => void) | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

type Handle = HeadlessHandle<
  PrimitiveSelectOptions,
  PrimitiveSelectState,
  PrimitiveSelectApi
>;

/** The options a host that passed none gets: one identity, not a new array. */
const EMPTY_OPTIONS: readonly ListboxOption[] = [];

const OWNED = [
  "value",
  "defaultValue",
  "multiple",
  "disabled",
  "readOnly",
  "invalid",
  "label",
  "options",
  "placeholder",
  "clearable",
  "searchable",
  "selectAll",
  "status",
  "indicator",
  "valueIcon",
  "name",
  "form",
  "required",
  "placement",
  "open",
  "defaultOpen",
  "onChange",
  "onValueChange",
  "onOpenChange",
  "onClear",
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
function SelectOptionRow(props: RowProps): JSX.Element {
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
function SelectGroup(props: SectionProps): JSX.Element {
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
            {(entry) => <SelectOptionRow handle={props.handle} entry={entry} />}
          </For>
        </>
      ),
    }),
    undefined,
    { index: props.index },
  );
}

export function Select(props: SelectProps): JSX.Element {
  const [local, _element] = splitProps(props, OWNED);

  const handle = usePrimitive(selectPrimitive, () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    multiple: local.multiple === true,
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    invalid: local.invalid === true,
    label: local.label ?? "",
    options: local.options ?? EMPTY_OPTIONS,
    placeholder: local.placeholder ?? "Select",
    clearable: local.clearable === true,
    searchable: local.searchable === true,
    selectAll: local.selectAll === true,
    ...(local.status === undefined ? {} : { status: local.status }),
    indicator: local.indicator === true,
    valueIcon: local.valueIcon === true,
    ...(local.name === undefined ? {} : { name: local.name }),
    ...(local.form === undefined ? {} : { form: local.form }),
    required: local.required === true,
    ...(local.placement === undefined ? {} : { placement: local.placement }),
    ...(local.open === undefined ? {} : { open: local.open }),
    ...(local.defaultOpen === undefined ? {} : { defaultOpen: local.defaultOpen }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
    ...(local.onOpenChange === undefined ? {} : { onOpenChange: local.onOpenChange }),
    ...(local.onClear === undefined ? {} : { onClear: local.onClear }),
    ...(local.id === undefined ? {} : { id: local.id }),
  }));

  const api = handle.api;
  const state = (): SelectPartState => handle.state() as unknown as SelectPartState;
  const sections = (): readonly OptionSection[] => {
    state();
    return api.sections() as readonly OptionSection[];
  };
  const selectedOption = (): ListboxOption | undefined => {
    const current = state();
    if (current.values.length !== 1) {
      return undefined;
    }
    return (local.options ?? EMPTY_OPTIONS).find((option) => option.value === current.values[0]);
  };

  let triggerEl: HTMLButtonElement | undefined;
  let root: HTMLDivElement | undefined;

  createEffect(() => {
    handle.revision();
    const target = props.ref;
    if (target === undefined) {
      return;
    }
    target({
      api: { ...api, focus: () => triggerEl?.focus() },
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
  const valueText = usePart(
    handle,
    "value",
    () => ({ children: state().text }),
    undefined,
  );
  const clearButton = usePart(handle, "clear", () => ({ children: "\u00d7" }), undefined);
  const triggerPart = usePart(
    handle,
    "button",
    () => ({
      ref: (node: HTMLButtonElement | null) => {
        triggerEl = node ?? undefined;
      },
      children: <>{valueIconPart}{valueText}</>,
    }),
    undefined,
  );
  // The clear control is a sibling of the trigger, not a child: a button may
  // not contain another button. The group is the positioned box the clear
  // button's absolute inset resolves against, so it stays at the trigger's end.
  const triggerGroup = (
    <div data-slot="select-trigger-group">
      {triggerPart}
      {clearButton}
    </div>
  );

  const searchInput = usePart(
    handle,
    "input",
    () => ({}),
    undefined,
  );
  const selectAllRow = usePart(
    handle,
    "all",
    () => ({ children: "Select all" }),
    undefined,
  );

  const listbox = usePart(
    handle,
    "listbox",
    () => ({
      children: (
        <>
          {selectAllRow}
          <For each={sections()}>
            {(section, index) =>
              section.group === undefined ? (
                <For each={section.options}>
                  {(entry) => <SelectOptionRow handle={handle} entry={entry} />}
                </For>
              ) : (
                <SelectGroup handle={handle} section={section} index={index()} />
              )
            }
          </For>
        </>
      ),
    }),
    undefined,
  );

  const statusRegion = usePart(
    handle,
    "status",
    () => ({ children: local.status }),
    undefined,
  );

  const content = usePart(
    handle,
    "content",
    () => ({
      style: PANEL_STYLE,
      children: (
        <>
          {searchInput}
          {listbox}
          {statusRegion}
        </>
      ),
    }),
    undefined,
    { portal: true },
  );

  return usePart<SelectPartState>(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      ref: (node: HTMLDivElement | null) => {
        root = node ?? undefined;
      },
      children: (
        <>
          {triggerGroup}
          {content}
          <For each={api.values()}>{(_value, index) => usePart(handle, "carrier", () => ({}), undefined, { index: index() })}</For>
        </>
      ),
    }),
    local.render,
  );
}

export {
  SelectRoot,
  SelectOption,
  SelectIcon,
  SelectLabel,
  SelectIndicator,
  SelectAll,
  SelectInput,
  SelectStatus,
  SelectListbox,
  SelectButton,
  SelectValue,
  SelectGroup,
  SelectContent,
  SelectClear,
} from "./select-parts";
export type { SelectRootProps } from "./select-parts";
