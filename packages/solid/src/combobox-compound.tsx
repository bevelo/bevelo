// The composed Combobox on Solid: the host writes the markup with these parts
// and `Combobox` (given children or `items`) provides the behavior they share.
// `createComboboxCompound` from core owns the selection, the query, the
// highlight and the registered rows; this file renders the parts and routes
// their gestures into it.
//
// Every part reads the shared object through context and tracks one version
// signal, so a part anywhere under the root follows every change.
//
// @stable — follows semver.

import {
  createContext,
  createSignal,
  createUniqueId,
  onCleanup,
  onMount,
  splitProps,
  useContext,
  createEffect,
  Show,
} from "solid-js";
import type { Accessor, JSX } from "solid-js";
import { comboboxMatchSegments, comboboxValueText, createComboboxCompound, createDetails } from "@bevelo/core";
import type {
  ChangeDetails,
  ComboboxCompound,
  ComboboxCompoundApi,
  ComboboxFilterSpec,
  ComboboxItemState,
  ComboboxMatchSegment,
  ComboboxReport,
} from "@bevelo/core";
import { useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** One entry of `items`: a value, an option, a separator or a labelled group. */
export type ComboboxListItem =
  | string
  | {
      readonly value: string;
      readonly label?: string | undefined;
      readonly disabled?: boolean | undefined;
      readonly group?: string | undefined;
      readonly [key: string]: unknown;
    }
  | { readonly type: "separator" }
  | { readonly type: "group"; readonly label?: string | undefined; readonly items: readonly ComboboxListItem[] };

/** The data `items` and `emptyItems` carry. */
export type ComboboxListData = readonly ComboboxListItem[];

/** The composed combobox's imperative surface. */
export type ComboboxCompoundHandle = ComboboxCompoundApi;

interface Scope {
  readonly compound: ComboboxCompound;
  readonly version: Accessor<number>;
  readonly status: () => string;
  readonly items: () => ComboboxListData;
}

/** The list a part outside a root receives: one identity, not a new array. */
const NO_ITEMS: ComboboxListData = [];

const ScopeContext = createContext<Scope>();
const ItemContext = createContext<{ readonly label: () => string; readonly selected: () => boolean }>();
const ChipContext = createContext<{ readonly value: () => string | undefined }>();
const GroupContext = createContext<string>();

/** The scope, with the version read so the caller tracks every change. */
function tracked(scope: Scope | undefined): Scope | undefined {
  scope?.version();
  return scope;
}

type DivProps = JSX.HTMLAttributes<HTMLDivElement>;
type SpanProps = JSX.HTMLAttributes<HTMLSpanElement>;
type ButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement>;

function call<E extends Event, T>(handler: unknown, event: E & { currentTarget: T; target: Element }): void {
  if (typeof handler === "function") (handler as (event: E) => void)(event);
  else if (Array.isArray(handler) && typeof handler[0] === "function") handler[0](handler[1], event);
}

/** What the composed root reads from `Combobox`'s props. */
export interface ComboboxCompoundRootProps {
  readonly value?: string | readonly string[] | null | undefined;
  readonly defaultValue?: string | readonly string[] | null | undefined;
  readonly open?: boolean | undefined;
  readonly defaultOpen?: boolean | undefined;
  readonly inputValue?: string | undefined;
  readonly defaultQuery?: string | undefined;
  readonly multiple?: boolean | undefined;
  readonly maxSelected?: number | undefined;
  readonly allowCustomValue?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly loop?: boolean | undefined;
  readonly label?: string | undefined;
  readonly status?: string | undefined;
  readonly items?: ComboboxListData | undefined;
  readonly emptyItems?: ComboboxListData | undefined;
  readonly itemToLabel?: ((value: string) => string) | undefined;
  readonly filter?: ComboboxFilterSpec | undefined;
  readonly onChange?: ((value: never, details: ChangeDetails<string>) => void) | undefined;
  readonly onOpenChange?: ((open: boolean, details: ChangeDetails<string>) => void) | undefined;
  readonly onInput?: ((text: string) => void) | undefined;
  readonly onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  readonly controller?: Controller<ComboboxCompoundApi> | undefined;
  readonly class?: string | undefined;
  readonly className?: string | undefined;
  readonly style?: JSX.CSSProperties | string | undefined;
  readonly children?: JSX.Element;
}

/** The composed root: provides the shared object and renders the root element. */
export function ComboboxCompoundRoot(props: ComboboxCompoundRootProps): JSX.Element {
  const [version, setVersion] = createSignal(0);
  const onReport = (report: ComboboxReport): void => {
    switch (report.kind) {
      case "value":
        props.onChange?.(
          (props.multiple === true ? [...report.values] : report.values[0]) as never,
          createDetails({ reason: report.reason, source: "programmatic" }),
        );
        break;
      case "open":
        props.onOpenChange?.(report.open, createDetails({ reason: report.reason, source: "programmatic" }));
        break;
      case "query":
        props.onInput?.(report.query);
        break;
      case "highlight":
        props.onHighlight?.(report.value, { index: report.index });
        break;
    }
  };
  const compound = createComboboxCompound({
    id: `bevelo-combobox-${createUniqueId()}`,
    init: {
      defaultValue: props.defaultValue,
      defaultOpen: props.defaultOpen,
      defaultQuery: props.defaultQuery,
      multiple: props.multiple,
      itemToLabel: props.itemToLabel,
    },
    read: () => ({
      value: props.value,
      open: props.open,
      inputValue: props.inputValue,
      multiple: props.multiple,
      maxSelected: props.maxSelected,
      allowCustomValue: props.allowCustomValue,
      disabled: props.disabled,
      readOnly: props.readOnly,
      loop: props.loop,
      itemToLabel: props.itemToLabel,
      filter: props.filter,
    }),
    onReport,
  });
  onCleanup(compound.subscribe(() => setVersion((n) => n + 1)));
  let root: HTMLDivElement | undefined;
  useControllerAttach(
    props.controller,
    compound.api(() => root?.ownerDocument.getElementById(compound.inputId)?.focus()),
  );
  // A controlled field changes without a gesture; the parts re-read it.
  createEffect(() => {
    void [props.value, props.open, props.inputValue, props.disabled, props.readOnly, props.multiple];
    setVersion((n) => n + 1);
  });
  const scope: Scope = {
    compound,
    version,
    status: () => props.status ?? "idle",
    items: () => (compound.query().trim() === "" && props.emptyItems !== undefined ? props.emptyItems : (props.items ?? [])),
  };
  return (
    <ScopeContext.Provider value={scope}>
      <div
        ref={(node) => (root = node)}
        data-slot="combobox"
        class={props.class ?? props.className}
        style={props.style}
        aria-label={props.label || undefined}
        data-disabled={props.disabled ? "" : undefined}
        data-readonly={props.readOnly ? "" : undefined}
        onKeyDown={(event) => {
          if (compound.key(event.key)) event.preventDefault();
        }}
      >
        {props.children}
      </div>
    </ScopeContext.Provider>
  );
}

/** The text field: typing filters the rows and opens the panel. */
export function ComboboxInput(props: JSX.InputHTMLAttributes<HTMLInputElement>): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["onInput"]);
  const compound = scope?.compound;
  return (
    <input
      type="text"
      role="combobox"
      data-part="input"
      id={compound?.inputId}
      aria-controls={compound?.listId}
      aria-autocomplete="list"
      aria-expanded={(tracked(scope)?.compound.isOpen() ?? false) ? "true" : "false"}
      aria-activedescendant={tracked(scope)?.compound.activeId()}
      disabled={tracked(scope)?.compound.disabled()}
      readOnly={tracked(scope)?.compound.readOnly()}
      value={tracked(scope)?.compound.query() ?? ""}
      {...rest}
      onInput={(event) => {
        compound?.dispatch({ type: "type", text: event.currentTarget.value });
        if (compound !== undefined && event.currentTarget.value !== compound.query()) {
          event.currentTarget.value = compound.query();
        }
        call(own.onInput, event);
      }}
    />
  );
}

/** A button that opens and closes the panel; a function child receives `{ open, disabled }`. */
export function ComboboxTrigger(
  props: Omit<ButtonProps, "children"> & {
    readonly children?: JSX.Element | ((state: { readonly open: boolean; readonly disabled: boolean }) => JSX.Element);
  },
): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["children", "onClick"]);
  const open = (): boolean => tracked(scope)?.compound.isOpen() ?? false;
  const disabled = (): boolean => tracked(scope)?.compound.disabled() ?? false;
  return (
    <button
      type="button"
      tabIndex={-1}
      data-part="trigger"
      aria-controls={scope?.compound.listId}
      aria-expanded={open() ? "true" : "false"}
      disabled={disabled()}
      {...rest}
      onClick={(event) => {
        scope?.compound.dispatch({ type: "open", open: !open(), reason: "imperative" });
        call(own.onClick, event);
      }}
    >
      {(() => {
        const children = own.children;
        return typeof children === "function" && children.length > 0
          ? (children as (state: { open: boolean; disabled: boolean }) => JSX.Element)({ open: open(), disabled: disabled() })
          : (children as JSX.Element);
      })()}
    </button>
  );
}

/** A button that clears the selection and the typed text. */
export function ComboboxClear(props: ButtonProps): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["children", "onClick"]);
  return (
    <button
      type="button"
      data-part="clear"
      disabled={(tracked(scope)?.compound.disabled() ?? false) || (scope?.compound.readOnly() ?? false)}
      {...rest}
      onClick={(event) => {
        scope?.compound.dispatch({ type: "clear" });
        call(own.onClick, event);
      }}
    >
      {own.children ?? "×"}
    </button>
  );
}

/** The field's visible label, tied to the input. */
export function ComboboxLabel(props: JSX.LabelHTMLAttributes<HTMLLabelElement>): JSX.Element {
  const scope = useContext(ScopeContext);
  return <label data-part="label" for={scope?.compound.inputId} {...props} />;
}

/** What the status and empty parts' function children receive. */
export interface ComboboxStatusState {
  readonly status: string;
  readonly loading: boolean;
  readonly count: number;
  readonly query: string;
  readonly empty: boolean;
}

function statusState(scope: Scope | undefined): ComboboxStatusState {
  const count = tracked(scope)?.compound.matchingCount() ?? 0;
  const status = scope?.status() ?? "idle";
  return { status, loading: status === "loading", count, query: scope?.compound.query() ?? "", empty: count === 0 };
}

function renderChild<State>(children: unknown, state: () => State): JSX.Element {
  return typeof children === "function" && (children as (state: State) => JSX.Element).length > 0
    ? (children as (state: State) => JSX.Element)(state())
    : (children as JSX.Element);
}

/** A polite live region; a function child receives the match count and the loading state. */
export function ComboboxStatus(
  props: Omit<DivProps, "children"> & { readonly children?: JSX.Element | ((state: ComboboxStatusState) => JSX.Element) },
): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["children"]);
  return (
    <div role="status" aria-live="polite" data-part="status" {...rest}>
      {renderChild(own.children, () => statusState(scope))}
    </div>
  );
}

/** What the create row's function child receives. */
export interface ComboboxCreateState {
  readonly query: string;
  readonly pending: boolean;
  readonly error: unknown;
}

/** A row offering the typed text; a promise from `onCreate` marks it pending until it settles. */
export function ComboboxCreate(
  props: Omit<DivProps, "children" | "onCreate"> & {
    readonly minLength?: number | undefined;
    readonly onCreate?: ((query: string) => unknown) | undefined;
    readonly children?: JSX.Element | ((state: ComboboxCreateState) => JSX.Element);
  },
): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["minLength", "onCreate", "children", "onClick"]);
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal<unknown>(undefined);
  const query = (): string => tracked(scope)?.compound.query().trim() ?? "";
  const shown = (): boolean => scope === undefined || query().length >= (own.minLength ?? 1);
  const create = (): void => {
    try {
      const result = own.onCreate?.(query());
      if (result !== null && typeof result === "object" && typeof (result as Promise<unknown>).then === "function") {
        setPending(true);
        setError(undefined);
        (result as Promise<unknown>).then(
          () => setPending(false),
          (reason: unknown) => {
            setPending(false);
            setError(reason);
          },
        );
      }
    } catch (reason) {
      setError(reason);
    }
  };
  return (
    <>
      <Show when={shown()}>
        <div
          role="option"
          aria-selected="false"
          aria-busy={pending() ? "true" : undefined}
          data-part="create"
          {...rest}
          onClick={(event) => {
            create();
            call(own.onClick, event);
          }}
        >
          {renderChild(own.children, () => ({ query: query(), pending: pending(), error: error() }))}
        </div>
      </Show>
    </>
  );
}

/** The panel: rendered while the combobox is open, or always with `keepMounted`. */
export function ComboboxContent(props: DivProps & { readonly keepMounted?: boolean | undefined }): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["keepMounted", "children"]);
  const open = (): boolean => tracked(scope)?.compound.isOpen() ?? true;
  return (
    <>
      <Show when={open() || own.keepMounted}>
        <div data-part="content" data-open={open() ? "" : undefined} hidden={!open()} {...rest}>
          {own.children}
        </div>
      </Show>
    </>
  );
}

/** What the list's function child receives. */
export interface ComboboxListState {
  readonly items: ComboboxListData;
  readonly highlightedValue: string | undefined;
}

/** The listbox; a function child receives `items` (or `emptyItems` while the query is empty). */
export function ComboboxList(
  props: Omit<DivProps, "children"> & { readonly children?: JSX.Element | ((state: ComboboxListState) => JSX.Element) },
): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["children"]);
  return (
    <div
      role="listbox"
      id={scope?.compound.listId}
      data-part="list"
      aria-multiselectable={tracked(scope)?.compound.multiple() ? "true" : undefined}
      {...rest}
    >
      {renderChild(own.children, () => ({
        items: tracked(scope)?.items() ?? NO_ITEMS,
        highlightedValue: scope?.compound.activeValue(),
      }))}
    </div>
  );
}

/** Shown while no row matches the query; a function child receives the status state. */
export function ComboboxEmpty(
  props: Omit<DivProps, "children"> & { readonly children?: JSX.Element | ((state: ComboboxStatusState) => JSX.Element) },
): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["children"]);
  return (
    <>
      <Show when={scope === undefined || statusState(scope).empty}>
        <div data-part="empty" {...rest}>
          {renderChild(own.children, () => statusState(scope))}
        </div>
      </Show>
    </>
  );
}

/** What the value part's function child receives. */
export interface ComboboxValueState {
  readonly value: string | readonly string[] | undefined;
  readonly values: readonly string[];
  readonly label: string;
  readonly labels: readonly string[];
  readonly placeholder: boolean;
}

/** The selected labels as text, or a function child's own rendering of them. */
export function ComboboxValue(
  props: Omit<SpanProps, "children"> & {
    readonly placeholder?: string | undefined;
    readonly maxLabels?: number | undefined;
    readonly getMoreLabel?: ((count: number) => string) | undefined;
    readonly children?: JSX.Element | ((state: ComboboxValueState) => JSX.Element);
  },
): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["placeholder", "maxLabels", "getMoreLabel", "children"]);
  const state = (): ComboboxValueState => {
    const values = tracked(scope)?.compound.values() ?? [];
    const labels = scope?.compound.labels() ?? [];
    return {
      value: scope?.compound.multiple() ? values : values[0],
      values,
      label: comboboxValueText(labels, own.maxLabels, own.getMoreLabel),
      labels,
      placeholder: values.length === 0,
    };
  };
  return (
    <span data-part="value" {...rest}>
      {own.children !== undefined
        ? renderChild(own.children, state)
        : state().placeholder
          ? own.placeholder
          : state().label}
    </span>
  );
}

/** The chips' container. */
export function ComboboxChips(props: DivProps): JSX.Element {
  return <div data-part="chips" {...props} />;
}

/** One selected value as a chip; a `ComboboxChipRemove` inside removes it. */
export function ComboboxChip(props: SpanProps & { readonly value?: string | undefined }): JSX.Element {
  const [own, rest] = splitProps(props, ["value", "children"]);
  return (
    <ChipContext.Provider value={{ value: () => own.value }}>
      <span data-part="chip" {...rest}>
        {own.children}
      </span>
    </ChipContext.Provider>
  );
}

/** Removes the surrounding chip's value. */
export function ComboboxChipRemove(props: ButtonProps): JSX.Element {
  const scope = useContext(ScopeContext);
  const chip = useContext(ChipContext);
  const [own, rest] = splitProps(props, ["children", "onClick"]);
  return (
    <button
      type="button"
      tabIndex={-1}
      data-part="chip-remove"
      {...rest}
      onClick={(event) => {
        const value = chip?.value();
        if (value !== undefined) scope?.compound.dispatch({ type: "remove", value });
        call(own.onClick, event);
      }}
    >
      {own.children ?? "×"}
    </button>
  );
}

/** A count of chips the host chose not to draw; a function child receives `{ count, labels }`. */
export function ComboboxChipsOverflow(
  props: Omit<SpanProps, "children"> & {
    readonly count?: number | undefined;
    readonly children?: JSX.Element | ((state: { readonly count: number; readonly labels: readonly string[] }) => JSX.Element);
  },
): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["count", "children"]);
  return (
    <span data-part="chips-overflow" {...rest}>
      {renderChild(own.children, () => {
        const labels = tracked(scope)?.compound.labels() ?? [];
        return { count: own.count ?? labels.length, labels };
      })}
    </span>
  );
}

/**
 * One choosable row. It registers its value and label with the root, hides
 * while the query filters it out, and selects on press. A function child
 * receives `{ selected, highlighted, disabled, maxReached }`.
 */
export function ComboboxItem(
  props: Omit<DivProps, "children" | "onSelect"> & {
    readonly value: string;
    readonly label?: string | undefined;
    readonly keywords?: readonly string[] | undefined;
    readonly disabled?: boolean | undefined;
    readonly onSelect?: ((value: string) => void) | undefined;
    readonly children?: JSX.Element | ((state: ComboboxItemState) => JSX.Element);
  },
): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["value", "label", "keywords", "disabled", "onSelect", "children", "onClick"]);
  const [element, setElement] = createSignal<HTMLDivElement>();
  const [text, setText] = createSignal<string>();
  const [rowId, setRowId] = createSignal<string>();
  const label = (): string => own.label ?? text() ?? own.value;
  const entry = () => ({
    value: own.value,
    label: label(),
    ...(own.keywords === undefined ? {} : { keywords: own.keywords }),
    ...(own.disabled === true ? { disabled: true } : {}),
  });
  onMount(() => {
    if (own.label === undefined) setText(element()?.textContent?.trim() || undefined);
    if (scope === undefined) return;
    const registration = scope.compound.register(entry(), element);
    setRowId(registration.id);
    createEffect(() => registration.update(entry()));
    onCleanup(() => registration.dispose());
  });
  const state = (): ComboboxItemState =>
    tracked(scope)?.compound.itemState(own.value, own.disabled === true) ?? {
      selected: false,
      highlighted: false,
      disabled: own.disabled === true,
      maxReached: false,
    };
  const shown = (): boolean =>
    scope === undefined || tracked(scope)?.compound.query() === "" || scope.compound.matches(entry());
  return (
    <ItemContext.Provider value={{ label, selected: () => state().selected }}>
      <Show when={shown()}>
        <div
          ref={setElement}
          role="option"
          id={rowId()}
          data-part="option"
          data-value={own.value}
          aria-selected={state().selected ? "true" : "false"}
          data-selected={state().selected ? "" : undefined}
          data-highlighted={state().highlighted ? "" : undefined}
          aria-disabled={state().disabled ? "true" : undefined}
          data-disabled={state().disabled ? "" : undefined}
          {...rest}
          onPointerMove={() => {
            if (scope === undefined || state().disabled) return;
            const index = scope.compound.visible().findIndex((row) => row.value === own.value);
            scope.compound.dispatch({ type: "highlight", value: own.value, index });
          }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            if (!state().disabled) {
              scope?.compound.dispatch({ type: "toggle", value: own.value });
              own.onSelect?.(own.value);
            }
            call(own.onClick, event);
          }}
        >
          {renderChild(own.children, state)}
        </div>
      </Show>
    </ItemContext.Provider>
  );
}

/** The row's label; a function child receives the label split around the typed query. */
export function ComboboxItemText(
  props: Omit<SpanProps, "children"> & {
    readonly children?: JSX.Element | ((state: { readonly segments: readonly ComboboxMatchSegment[] }) => JSX.Element);
  },
): JSX.Element {
  const scope = useContext(ScopeContext);
  const item = useContext(ItemContext);
  const [own, rest] = splitProps(props, ["children"]);
  const label = (): string => item?.label() ?? "";
  return (
    <span data-part="label" {...rest}>
      {own.children !== undefined
        ? renderChild(own.children, () => ({ segments: comboboxMatchSegments(label(), tracked(scope)?.compound.query() ?? "") }))
        : label()}
    </span>
  );
}

/** The selected row's mark; renders only while its row is selected unless `keepMounted`. */
export function ComboboxItemIndicator(props: SpanProps & { readonly keepMounted?: boolean | undefined }): JSX.Element {
  const item = useContext(ItemContext);
  const [own, rest] = splitProps(props, ["keepMounted", "children"]);
  const selected = (): boolean => item?.selected() ?? false;
  return (
    <>
      <Show when={selected() || own.keepMounted}>
        <span data-part="indicator" aria-hidden="true" data-selected={selected() ? "" : undefined} hidden={!selected()} {...rest}>
          {own.children}
        </span>
      </Show>
    </>
  );
}

/** A decorative icon inside a row; `mirror` flips it in right-to-left text. */
export function ComboboxItemIcon(props: SpanProps & { readonly mirror?: boolean | undefined }): JSX.Element {
  const [own, rest] = splitProps(props, ["mirror"]);
  return <span data-part="icon" aria-hidden="true" data-mirror={own.mirror ? "" : undefined} {...rest} />;
}

/** A decorative icon for the selected value beside the field. */
export function ComboboxValueIcon(props: SpanProps): JSX.Element {
  return <span data-part="value-icon" aria-hidden="true" {...props} />;
}

/** A labelled run of rows; a `ComboboxGroupLabel` inside names it. */
export function ComboboxGroup(props: DivProps & { readonly label?: string | undefined }): JSX.Element {
  const id = `bevelo-combobox-group-${createUniqueId()}`;
  const [, rest] = splitProps(props, ["label"]);
  return (
    <GroupContext.Provider value={id}>
      <div role="group" data-part="group" aria-labelledby={id} {...rest} />
    </GroupContext.Provider>
  );
}

/** The heading of the surrounding group. */
export function ComboboxGroupLabel(props: DivProps): JSX.Element {
  const id = useContext(GroupContext);
  return <div id={id} data-part="label" data-scope="group" {...props} />;
}

/** A rule between groups. */
export function ComboboxSeparator(props: DivProps): JSX.Element {
  return <div role="separator" data-part="separator" {...props} />;
}

/** Selects every enabled row, or clears them once all are chosen; a function child receives `{ checked, indeterminate }`. */
export function ComboboxSelectAll(
  props: Omit<DivProps, "children"> & {
    readonly children?: JSX.Element | ((state: { readonly checked: boolean; readonly indeterminate: boolean }) => JSX.Element);
  },
): JSX.Element {
  const scope = useContext(ScopeContext);
  const [own, rest] = splitProps(props, ["children", "onClick"]);
  const state = () => tracked(scope)?.compound.selectAllState() ?? { checked: false, indeterminate: false };
  return (
    <div
      role="option"
      data-part="select-all"
      aria-selected={state().checked ? "true" : "false"}
      data-indeterminate={state().indeterminate ? "" : undefined}
      {...rest}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        scope?.compound.selectAll();
        call(own.onClick, event);
      }}
    >
      {own.children === undefined ? "Select all" : renderChild(own.children, state)}
    </div>
  );
}
