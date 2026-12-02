// <bevelo-select> — strict custom element: the trigger group in the host, the
// panel portalled into the layer root via Core's `portal: true` (or into
// `container`), carriers for the form. Positioning, dismissal, disabled close
// arbitration, and focus follow run from Core `slot.bind`.
//
// Beyond the primitive's options: `side` and `align` compose into `placement`;
// `bevelo-query-change` and `bevelo-highlight` report the search text and the
// active row; `renderOption`, `renderValue` and `renderEmpty` let the host
// render a row, the trigger's value and the panel's empty content;
// `selectAllText` names the select-all row; `api` adds `focus`, `setValue` and
// `getValue` to the primitive's api.
//
// @stable — follows semver.

import { selectPrimitive } from "@bevelo/core/primitives/select";
import { resolvePlacement } from "@bevelo/core";
import type {
  Alignment,
  Child,
  ListboxOption,
  Placement,
  PrimitiveFactory,
  PrimitiveSelectApi,
  PrimitiveSelectOptions,
  PrimitiveSelectState,
  Side,
} from "@bevelo/core";
import { asChildren, defineStrictElement, portalContainerOf } from "../strict/element";
import type { StrictElementEvents } from "../strict/element";
import { formField } from "../strict/form-value";

/** Content a render property returns: a description, a node, or a list of either. */
export type SelectRendered = Child | Node | readonly (Child | Node)[];

/** What `renderOption` receives beside the option. */
export interface SelectOptionState {
  readonly option: ListboxOption;
  /** Position among the options. */
  readonly index: number;
  readonly selected: boolean;
  /** The keyboard's current row. */
  readonly active: boolean;
  readonly disabled: boolean;
}

/** What `renderValue` receives: the selection as the trigger shows it. */
export interface SelectValueState {
  /** The trigger's text for the selection; "" with no selection. */
  readonly label: string;
  /** Each selected option's label. */
  readonly labels: readonly string[];
  readonly value: string | readonly string[] | null;
  readonly values: readonly string[];
  /** True while nothing is selected. */
  readonly placeholder: boolean;
}

/** What `renderEmpty` receives. */
export interface SelectEmptyState {
  /** The `status` option, "idle" when unset. */
  readonly status: string;
  /** The search field's text. */
  readonly query: string;
  /** Rows the listbox shows. */
  readonly count: number;
  readonly empty: boolean;
  /** `status === "loading"`. */
  readonly loading: boolean;
}

/** The element's `api`: the primitive's api plus the trigger's focus and value access. */
export interface SelectApi extends PrimitiveSelectApi {
  /** Focuses the trigger. */
  focus(): void;
  /** `null` clears; an array clears, then selects each; a string selects it. */
  setValue(value: string | readonly string[] | null): void;
  getValue(): string | string[] | undefined;
}

/** Where the panel portals: an element, a fragment, or a function returning one. */
export type SelectContainer = HTMLElement | DocumentFragment | (() => HTMLElement | DocumentFragment);

/** The element's props: the primitive's options plus what the element adds. */
export type SelectElementOptions = PrimitiveSelectOptions & {
  /** The panel's side of the trigger; `placement` wins when both are set. */
  side?: Side | undefined;
  /** The panel's alignment along that side. */
  align?: Alignment | undefined;
  /** The select-all row's text. Defaults to "Select all". */
  selectAllText?: string | undefined;
  /** Reports the search field's text as it changes. */
  onQueryChange?: ((query: string) => void) | undefined;
  /** Reports the active row's value and index (-1 for none) as the keyboard moves. */
  onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  /** Renders one row's content in place of its icon, label and indicator. */
  renderOption?: ((option: ListboxOption, state: SelectOptionState) => SelectRendered) | undefined;
  /** Renders the trigger's value in place of the selected labels. */
  renderValue?: ((state: SelectValueState) => SelectRendered) | undefined;
  /** Renders the panel's content while the listbox has no rows. */
  renderEmpty?: ((state: SelectEmptyState) => SelectRendered) | undefined;
  /** Where the panel portals instead of the layer root. */
  container?: SelectContainer | undefined;
};

interface IndexedEntry {
  index: number;
  option: ListboxOption;
}

interface SelectSection {
  group?: string;
  options: readonly IndexedEntry[];
}

interface SelectRootState {
  readonly value?: string | string[] | null;
  readonly values?: readonly string[];
  readonly text?: string;
  readonly activeValue?: string | undefined;
  readonly activeIndex?: number | undefined;
  readonly query?: string;
}

interface SelectHost extends HTMLElement {
  renderOption?: SelectElementOptions["renderOption"];
  renderValue?: SelectElementOptions["renderValue"];
  renderEmpty?: SelectElementOptions["renderEmpty"];
  container?: SelectContainer;
  renderNow(): void;
}

const PANEL_STYLE = "position: absolute; margin: 0;";

function valueState(state: SelectRootState, options: readonly ListboxOption[]): SelectValueState {
  const values = state.values ?? [];
  const labels = values.map((value) => options.find((option) => option.value === value)?.label ?? value);
  return {
    label: values.length === 0 ? "" : state.text || labels.join(", "),
    labels,
    value: state.value ?? null,
    values,
    placeholder: values.length === 0,
  };
}

const element = defineStrictElement(
  selectPrimitive as unknown as PrimitiveFactory<SelectElementOptions, PrimitiveSelectState, SelectApi>,
  {
    tag: "bevelo-select",
    form: formField("value"),
    bindings: {
      value: "text",
      defaultValue: "text",
      multiple: "boolean",
      disabled: "boolean",
      readOnly: "boolean",
      invalid: "boolean",
      label: "text",
      placeholder: "text",
      clearable: "boolean",
      searchable: "boolean",
      selectAll: "boolean",
      status: "text",
      indicator: "boolean",
      valueIcon: "boolean",
      placement: "text",
      side: "text",
      align: "text",
      selectAllText: "text",
      open: "boolean",
      defaultOpen: "boolean",
      id: "text",
    },
    events: {
      onChange: "bevelo-change",
      onOpenChange: "bevelo-open-change",
      onClear: "bevelo-clear",
      onQueryChange: "bevelo-query-change",
      onHighlight: "bevelo-highlight",
    },
    properties: ["renderOption", "renderValue", "renderEmpty", "container"],
    mapOptions: (options) => {
      if (options.side === undefined && options.align === undefined) return options;
      const { placement } = resolvePlacement({
        placement: options.placement as Placement | undefined,
        side: options.side as Side | undefined,
        align: options.align as Alignment | undefined,
        defaultPlacement: "bottom",
      });
      return { ...options, placement };
    },
    bind: (host, instance) => {
      const select = host as SelectHost;
      const api = instance.api as PrimitiveSelectApi;
      const rootState = (): SelectRootState => (instance.part("root")?.state ?? {}) as SelectRootState;
      const report = (name: "onQueryChange" | "onHighlight", ...args: unknown[]): void => {
        const callback = (instance.options() as Record<string, unknown>)[name];
        if (typeof callback === "function") (callback as (...values: unknown[]) => void)(...args);
      };
      let seen = { active: rootState().activeValue, query: rootState().query ?? "" };
      const unsubscribe = instance.subscribeLive(() => {
        const state = rootState();
        const previous = seen;
        seen = { active: state.activeValue, query: state.query ?? "" };
        if (previous.active !== seen.active) {
          // The active row is live state: rows rendered by the host re-render
          // to see it.
          if (select.renderOption !== undefined) select.renderNow();
          report("onHighlight", seen.active, { index: state.activeIndex ?? -1 });
        }
        if (previous.query !== seen.query) report("onQueryChange", seen.query);
      });
      const controller: SelectApi = {
        ...api,
        focus: () => host.querySelector<HTMLElement>('[data-part="button"]')?.focus(),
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
          for (const item of next) api.select(item);
        },
        getValue: () => (rootState().value ?? undefined) as string | string[] | undefined,
      };
      Object.defineProperty(host, "api", { configurable: true, get: () => controller });
      return () => {
        unsubscribe();
        delete (host as { api?: unknown }).api;
      };
    },
    afterRender: (host) => {
      const given = (host as SelectHost).container;
      const target = typeof given === "function" ? given() : given;
      const portal = portalContainerOf(host);
      if (target !== undefined && portal !== undefined && portal.parentNode !== target) {
        target.append(portal);
      }
    },
    compose: ({ part, instance, options, host }) => {
      const select = host as SelectHost | undefined;
      // The instance state carries `value` (singular, string or list); `values`
      // only exists in the root part's computed state.
      const state = instance.get() as { value?: string | readonly string[] };
      const rootState = (instance.part("root")?.state ?? {}) as SelectRootState;
      const list = (options.options ?? []) as readonly ListboxOption[];
      const rawValue = state.value;
      const selected: readonly string[] = typeof rawValue === "string" ? [rawValue] : rawValue ?? [];
      const selectedOption = selected.length === 1
        ? list.find((option) => option.value === selected[0])
        : undefined;

      const valueText = instance.part("value")?.state as { text?: string } | undefined;
      const renderValue = select?.renderValue;
      const valueNode = part(
        "value",
        renderValue === undefined ? [valueText?.text ?? ""] : asChildren(renderValue(valueState(rootState, list))),
      );
      const valueIcon = part(
        "icon",
        selectedOption?.icon === undefined ? [] : [selectedOption.icon],
        {},
        { scope: "value" },
      );
      const clearButton = part("clear", ["×"]);
      const triggerButton = part("button", [valueIcon, valueNode]);
      const trigger = {
        tag: "div",
        key: "trigger-group",
        attrs: { "data-slot": "select-trigger-group" },
        children: [triggerButton, clearButton] as unknown as Child[],
      } as unknown as Child;

      const search = part("input");
      const selectAllText = typeof options.selectAllText === "string" ? options.selectAllText : "Select all";
      const selectAllRow = part("all", [selectAllText]);

      const api = instance.api as { sections(): readonly SelectSection[]; visible(): readonly unknown[] };
      const renderOption = select?.renderOption;
      const optionRow = (entry: IndexedEntry): Child => {
        const address = { index: entry.index, scope: "item" };
        let content: (Child | Node)[];
        if (renderOption !== undefined) {
          const rowState = instance.part("option", { index: entry.index })?.state as
            | { selected?: boolean; active?: boolean }
            | undefined;
          content = asChildren(renderOption(entry.option, {
            option: entry.option,
            index: entry.index,
            selected: rowState?.selected === true,
            active: rowState?.active === true,
            disabled: entry.option.disabled === true,
          }));
        } else {
          content = [
            part("icon", entry.option.icon === undefined ? [] : [entry.option.icon], {}, address),
            part("label", [entry.option.label], {}, address),
            part("indicator", ["✓"], {}, address),
          ];
        }
        return part("option", content, { key: entry.option.value }, { index: entry.index });
      };

      const rows: Child[] = [];
      api.sections().forEach((section, index) => {
        if (section.group === undefined) {
          for (const entry of section.options) {
            rows.push(optionRow(entry));
          }
          return;
        }
        const groupLabel = part("label", [section.group], {}, { index, scope: "group" });
        rows.push(
          part("group", [groupLabel, ...section.options.map(optionRow)], {}, { index }),
        );
      });

      const listbox = part("listbox", [selectAllRow, ...rows]);
      const statusText = typeof options.status === "string" ? options.status : undefined;
      const statusRegion = part("status", statusText === undefined ? [] : [statusText]);
      const count = api.visible().length;
      const renderEmpty = select?.renderEmpty;
      const emptyNode = renderEmpty === undefined || count > 0
        ? null
        : ({
            tag: "div",
            key: "empty",
            attrs: { "data-part": "empty" },
            children: asChildren(renderEmpty({
              status: statusText ?? "idle",
              query: rootState.query ?? "",
              count,
              empty: true,
              loading: statusText === "loading",
            })),
          } as unknown as Child);
      const content = part("content", [search, emptyNode, listbox, statusRegion], { style: PANEL_STYLE });

      const carriers = selected.map((value, index) =>
        part("carrier", [], { key: `carrier:${value}:${index}` }, { index }),
      );

      return [part("root", [trigger, ...carriers]), content];
    },
  },
);

export const UiSelectElement = element;

/** The element's events by name, with each `detail` typed. */
export type SelectElementEventMap = StrictElementEvents<typeof UiSelectElement>;

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-select": InstanceType<typeof UiSelectElement>;
  }
}
