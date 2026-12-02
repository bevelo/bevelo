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
// The markup: `div[data-slot=select]`, the trigger
// (`data-part=button`), the value span, the optional value icon and clear button,
// and a portalled panel (`data-slot=select-content`) with the search field, the
// listbox, the select-all row, the groups and the status region.
//
// Beyond the primitive's options: `side`/`align` compose the placement,
// `container` is where the panel portals, `onQueryChange` and `onHighlight`
// report the search text and the active row, `item`, `selection` and `empty`
// render a row's content, the trigger's value and the panel's empty content,
// `selectAllLabel` names the select-all row, and `controller` (from
// `createSelectController()`) reaches the api plus `focus`, `setValue` and
// `getValue`.
//
// @stable — follows semver.

import {
  For,
  Show,
  createEffect,
  createSignal,
  onCleanup,
  splitProps,
} from "solid-js";
import type { JSX } from "solid-js";
import { resolvePlacement, selectPrimitive } from "@bevelo/core";
import type {
  Alignment,
  IndexedOption,
  ListboxOption,
  OptionSection,
  Placement,
  PrimitiveSelectApi,
  PrimitiveSelectOptions,
  PrimitiveSelectState,
  PrimitiveSelectValueChange,
  Rect,
  Side,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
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

/** The primitive's api plus the trigger's focus and value access. */
export interface SelectApi extends PrimitiveSelectApi {
  /** Focuses the trigger. */
  focus(): void;
  /** `null` clears; an array clears, then selects each value; a string selects it. */
  setValue(value: string | readonly string[] | null): void;
  /** The selection in effect, or undefined. */
  getValue(): string | string[] | undefined;
}

/** What the `ref` receives: the api plus the root element. */
export interface SelectHandle {
  readonly api: SelectApi;
  readonly element: HTMLDivElement;
}

/** One row's state, as `item` receives it. Its fields track. */
export interface SelectItemState {
  readonly option: ListboxOption;
  readonly index: number;
  readonly selected: boolean;
  readonly active: boolean;
  readonly disabled: boolean;
}

/** The trigger's selection, as `selection` receives it. Its fields track. */
export interface SelectValueState {
  /** The trigger's text for the selection; "" with nothing selected. */
  readonly label: string;
  /** Every selected option's label, in selection order. */
  readonly labels: readonly string[];
  readonly value: string | readonly string[] | null;
  readonly values: readonly string[];
  /** Whether nothing is selected, so the placeholder is showing. */
  readonly placeholder: boolean;
}

/** The list's state, as `empty` receives it. Its fields track. */
export interface SelectListState {
  /** The `status` prop, or "idle". */
  readonly status: string;
  /** The search field's text. */
  readonly query: string;
  /** How many rows the list shows. */
  readonly count: number;
  readonly empty: boolean;
  /** Whether `status` is "loading". */
  readonly loading: boolean;
}

/** Where the panel portals: an element, a fragment, or a function returning one. */
export type SelectContainer =
  | HTMLElement
  | DocumentFragment
  | null
  | (() => HTMLElement | DocumentFragment | undefined);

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
  /** Wins over `side` and `align`. */
  placement?: Placement | undefined;
  /** The panel's preferred side; composes with `align` into the placement. */
  side?: Side | undefined;
  align?: Alignment | undefined;
  /** Main-axis gap in pixels. Defaults to 8. */
  offset?: number | undefined;
  alignOffset?: number | undefined;
  /** Collision padding against the boundary. */
  padding?: number | undefined;
  boundary?: (() => Rect | undefined) | undefined;
  /** Where the panel portals. Defaults to the document's layer root. */
  container?: SelectContainer | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onChange?: PrimitiveSelectValueChange | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  onClear?: (() => void) | undefined;
  /** Reports the search field's text as it changes. */
  onQueryChange?: ((query: string) => void) | undefined;
  /** Reports the highlighted row's value and index whenever the highlight moves. */
  onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  /** Renders a row's content in place of its icon, label and check mark. */
  item?: ((state: SelectItemState) => JSX.Element) | undefined;
  /** Renders the trigger's value in place of its text. */
  selection?: ((state: SelectValueState) => JSX.Element) | undefined;
  /** Rendered as `div[data-part="empty"]` inside the panel while the list has no rows. */
  empty?: ((state: SelectListState) => JSX.Element) | undefined;
  /** The select-all row's text. Defaults to "Select all". */
  selectAllLabel?: string | undefined;
  /** Receives the api while the select is mounted; create one with `createSelectController()`. */
  controller?: Controller<SelectApi> | undefined;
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
  "side",
  "align",
  "offset",
  "alignOffset",
  "padding",
  "boundary",
  "container",
  "open",
  "defaultOpen",
  "onChange",
  "onOpenChange",
  "onClear",
  "onQueryChange",
  "onHighlight",
  "item",
  "selection",
  "empty",
  "selectAllLabel",
  "controller",
  "id",
  "render",
  "ref",
] as const;

/** Where the panel sits before the engine writes a transform. */
const PANEL_STYLE = { position: "fixed", left: "0", top: "0" } as const;

interface RowProps {
  readonly handle: Handle;
  readonly entry: IndexedOption;
  readonly item: ((state: SelectItemState) => JSX.Element) | undefined;
  readonly active: () => string | undefined;
}

/** One option row. */
function SelectOptionRow(props: RowProps): JSX.Element {
  const option = (): ListboxOption => props.entry.option;
  const render = props.item;
  if (render !== undefined) {
    const handle = props.handle;
    const state: SelectItemState = {
      get option() {
        return option();
      },
      get index() {
        return props.entry.index;
      },
      get selected() {
        return (handle.state()["values"] as readonly string[]).includes(option().value);
      },
      get active() {
        return handle.api.isOpen() && props.active() === option().value;
      },
      get disabled() {
        return option().disabled === true;
      },
    };
    return usePart(handle, "option", () => ({ children: render(state) }), undefined, {
      index: props.entry.index,
    });
  }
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
  readonly item: ((state: SelectItemState) => JSX.Element) | undefined;
  readonly active: () => string | undefined;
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
            {(entry) => (
              <SelectOptionRow handle={props.handle} entry={entry} item={props.item} active={props.active} />
            )}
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

  const resolved = () =>
    resolvePlacement({
      placement: local.placement,
      side: local.side,
      align: local.align,
      offset: local.offset,
      alignOffset: local.alignOffset,
      padding: local.padding,
      boundary: local.boundary,
      defaultPlacement: "bottom",
      defaultOffset: 8,
    });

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
    ...placementOptions(resolved()),
    ...(local.open === undefined ? {} : { open: local.open }),
    ...(local.defaultOpen === undefined ? {} : { defaultOpen: local.defaultOpen }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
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

  const controller: SelectApi = {
    ...api,
    focus: () => triggerEl?.focus(),
    setValue(next) {
      if (next === null) {
        api.clear();
        return;
      }
      if (typeof next === "string") {
        api.select(next);
        return;
      }
      api.clear();
      for (const value of next) api.select(value);
    },
    getValue: () => (handle.instance.get().value ?? undefined) as string | string[] | undefined,
  };
  useControllerAttach(local.controller, controller);

  createEffect(() => {
    handle.revision();
    const target = props.ref;
    if (target === undefined) {
      return;
    }
    target({ api: controller, element: root as HTMLDivElement });
    onCleanup(() => target(null));
  });

  // The active row is live-only state: it notifies `subscribeLive`, not the
  // render subscription the parts track.
  const [active, setActive] = createSignal(api.activeValue());
  let seenQuery = handle.instance.get().query;
  onCleanup(
    handle.instance.subscribeLive(() => {
      const value = api.activeValue();
      if (value !== active()) {
        setActive(() => value);
        local.onHighlight?.(value, { index: api.activeEntry()?.index ?? -1 });
      }
      const query = handle.instance.get().query;
      if (query !== seenQuery) {
        seenQuery = query;
        local.onQueryChange?.(query);
      }
    }),
  );

  const selection = local.selection;
  const labelsOf = (values: readonly string[]): string[] => {
    const options = local.options ?? EMPTY_OPTIONS;
    return values.map((value) => options.find((option) => option.value === value)?.label ?? value);
  };
  const selectionState: SelectValueState = {
    get label() {
      const current = state();
      return current.values.length === 0 ? "" : current.text || labelsOf(current.values).join(", ");
    },
    get labels() {
      return labelsOf(state().values);
    },
    get value() {
      return state().value ?? null;
    },
    get values() {
      return state().values;
    },
    get placeholder() {
      return state().values.length === 0;
    },
  };

  const count = (): number => {
    state();
    return api.visible().length;
  };
  const listState: SelectListState = {
    get status() {
      return local.status ?? "idle";
    },
    get query() {
      return state().query;
    },
    get count() {
      return count();
    },
    get empty() {
      return count() === 0;
    },
    get loading() {
      return local.status === "loading";
    },
  };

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
    () => ({ children: selection === undefined ? state().text : selection(selectionState) }),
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
    () => ({ children: local.selectAllLabel ?? "Select all" }),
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
                  {(entry) => (
                    <SelectOptionRow handle={handle} entry={entry} item={local.item} active={active} />
                  )}
                </For>
              ) : (
                <SelectGroup handle={handle} section={section} index={index()} item={local.item} active={active} />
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

  const empty = local.empty;
  const emptyContent =
    empty === undefined ? null : (
      <Show when={listState.empty}>
        <div data-part="empty">{empty(listState)}</div>
      </Show>
    );

  const container = typeof local.container === "function" ? local.container() : local.container;
  const content = usePart(
    handle,
    "content",
    () => ({
      style: PANEL_STYLE,
      children: (
        <>
          {searchInput}
          {emptyContent}
          {listbox}
          {statusRegion}
        </>
      ),
    }),
    undefined,
    { portal: true, mount: container ?? undefined },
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

/** A controller for a `Select`: its api, once the select is mounted. */
export function createSelectController(): Controller<SelectApi> {
  return createController<SelectApi>();
}

/** The resolved placement as primitive options, leaving out what is unset. */
function placementOptions(resolved: ReturnType<typeof resolvePlacement>): Partial<PrimitiveSelectOptions> {
  return {
    placement: resolved.placement,
    ...(resolved.offset === undefined ? {} : { offset: resolved.offset }),
    ...(resolved.alignOffset === undefined ? {} : { alignOffset: resolved.alignOffset }),
    ...(resolved.padding === undefined ? {} : { padding: resolved.padding }),
    ...(resolved.boundary === undefined ? {} : { boundary: resolved.boundary }),
  };
}

export {
  SelectRootPart,
  SelectOptionPart,
  SelectIconPart,
  SelectLabelPart,
  SelectIndicatorPart,
  SelectAllPart,
  SelectInputPart,
  SelectStatusPart,
  SelectListboxPart,
  SelectButtonPart,
  SelectValuePart,
  SelectGroupPart,
  SelectContentPart,
  SelectClearPart,
} from "./select-parts";
export type { SelectRootPartProps } from "./select-parts";
