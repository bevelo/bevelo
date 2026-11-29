// Tabs for host markup, on the headless kernel.
//
// The view-based `tabs` owns its elements. This primitive is the other half: the
// host wrote the markup, and a bind layer writes roles, ARIA, ids and state onto
// it. The primitive owns the decisions; it never reads or creates a node.
//
// The model is deliberately **DOM-authoritative** for the uncontrolled
// selection, the same rule `components/attached-tabs.ts` follows: the selection
// the markup reports (`aria-selected` on the tabs) is the selection, so a host
// that re-runs the bind layer keeps whatever the user chose and no second copy
// of the value can drift. `items[].selected` carries that marker; a controlled
// `value` still wins, and a controlled value that names nothing selects nothing
// rather than quietly choosing another tab.
//
// The unordered answer is derived on every call, so the bridge can feed a fresh
// item list after it writes a marker (a click, a keyboard move, a tab appended
// after mount) and the next part read already agrees with the document.
//
// What the primitive owns:
//
// - the selection: controlled `value`, else the markup's selected item, else
//   `defaultValue`, else the first enabled tab;
// - the tab stop: the value the bridge last focused while it is still
//   reachable, else the selected tab, else the first enabled one;
// - the movement model: `stepFocus(±1)` wraps and skips disabled tabs,
//   `edgeFocus` goes to the ends; the bridge maps a key to a step;
// - the ids: `<prefix>-tab-<index>` and `<prefix>-panel-<index>`, index-based
//   because the markup has no item model, from the root's `id` or a generated
//   prefix. A host id on the element wins and is reported back through the
//   `aria-controls`/`aria-labelledby` wiring, so the bridge never rewrites one.
//
// Parts are addressed by item index, one entry per `data-tab` in document order.
// `tab` and `panel` parts return the attributes to write; a value of `undefined`
// means "leave the attribute alone" and `""` means "present it empty" (the
// attach layer's `write` contract).
//
// It does **not** own focus: focusing an element is DOM. After a move the bridge
// focuses the element whose tab id matches `focusValue()`.
//
// Status: the primitive is the model a primitive-to-`AttachContext` bridge
// (plan W2-25) consumes. `attaching.ts` has no such bridge yet and
// `components/attached-tabs.ts` is the shipped Attachable, so the public
// `attachedTabs` export remains the view-based behaviour: this module adds the
// headless model, it does not replace one.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { createInstanceId } from "../id";

/** One tab, the values the pattern needs, and the panel it controls. */
export interface PrimitiveAttachedTabsItem {
  /** The host tab's `data-value`; it is the selection value. */
  readonly value: string;
  /** Read from the host element: a disabled tab cannot be selected or reached. */
  readonly disabled?: boolean;
  /**
   * The host markup's `aria-selected="true"`, read by the bridge on every
   * refresh. This is the uncontrolled selection; a controlled `value` ignores it.
   */
  readonly selected?: boolean;
  /** The host tab's own id, when it wrote one. The primitive then generates none. */
  readonly id?: string;
  /** The matching host panel, when the host wrote one. */
  readonly panel?: {
    /** The host panel's own id, when it wrote one. */
    readonly id?: string;
  };
}

/** Axis of the tablist, and therefore which arrow keys move. */
export type PrimitiveAttachedTabsOrientation = "horizontal" | "vertical";

/** Whether moving focus also selects, or selection waits for Enter/Space. */
export type PrimitiveAttachedTabsActivationMode = "automatic" | "manual";

export type PrimitiveAttachedTabsOptions = {
  /** The host's selected value. Present makes the tabs controlled. */
  value?: string;
  /** The uncontrolled initial value, used when the markup selects nothing. */
  defaultValue?: string;
  orientation?: PrimitiveAttachedTabsOrientation;
  activationMode?: PrimitiveAttachedTabsActivationMode;
  /** The tabs in document order, with the panel each one controls. */
  items?: readonly PrimitiveAttachedTabsItem[];
  /** The root element's id, when the host wrote one; the id prefix. */
  id?: string;
  /**
   * A stable, document-unique seed for the generated id prefix. The adapter
   * supplies it when it has one; a host never has to. It is not written on any
   * element.
   */
  idSeed?: string;
  /** Reports the next value; the host owns what follows. */
  onChange?: (value: string) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (value: string) => void;
};

export type PrimitiveAttachedTabsState = {
  /** The value the bridge last focused or clicked, or "" when none. */
  focused: string;
  /** The generated id prefix, allocated once at creation. */
  autoId: string;
};

export type PrimitiveAttachedTabsApi = {
  /** The value the markup and the options currently agree is selected. */
  selectedValue(): string | undefined;
  /** Reports a selection exactly as a click would; unknown or disabled values
   * are ignored. The bridge writes the marker and refreshes the item list. */
  select(value: string): void;
  /** Makes one tab the tab stop without selecting it. */
  setFocus(value: string): void;
  /** The value carrying the tab stop, or "" when there is none. */
  focusValue(): string;
  /** Moves the tab stop one enabled tab forward or back, wrapping at the ends. */
  stepFocus(delta: 1 | -1): void;
  /** Moves the tab stop to the first or last enabled tab. */
  edgeFocus(to: "first" | "last"): void;
  /** The id the tab at `index` carries (generated or the host's). */
  tabId(index: number): string;
  /** The id the panel at `index` carries (generated or the host's). */
  panelId(index: number): string;
};

function itemsOf(
  options: PrimitiveAttachedTabsOptions,
): readonly PrimitiveAttachedTabsItem[] {
  return options.items ?? [];
}

/**
 * The value the DOM should show as selected.
 *
 * Controlled tabs report exactly the host's value; an unknown or disabled value
 * selects nothing. Uncontrolled tabs keep what the markup already says and fall
 * back to `defaultValue`, then the first enabled tab.
 */
function activeOf(options: PrimitiveAttachedTabsOptions): string | undefined {
  const enabled = itemsOf(options).filter((item) => item.disabled !== true);
  if (options.value !== undefined) {
    return enabled.find((item) => item.value === options.value)?.value;
  }
  const selected = enabled.find((item) => item.selected === true);
  if (selected !== undefined) {
    return selected.value;
  }
  const preferred = enabled.find((item) => item.value === (options.defaultValue ?? ""));
  return (preferred ?? enabled[0])?.value;
}

/** The element that carries tabindex=0: last focused, else selected, else the
 * first enabled tab. All-disabled tabs have no tab stop at all. */
function tabStopOf(
  options: PrimitiveAttachedTabsOptions,
  focused: string,
): string | undefined {
  const enabled = itemsOf(options).filter((item) => item.disabled !== true);
  const byFocus = enabled.find((item) => item.value === focused);
  if (byFocus !== undefined) {
    return byFocus.value;
  }
  const active = activeOf(options);
  return (enabled.find((item) => item.value === active) ?? enabled[0])?.value;
}

/** The id prefix: the root's id when it has one, the generated one otherwise. */
function prefixOf(
  state: PrimitiveAttachedTabsState,
  options: PrimitiveAttachedTabsOptions,
): string {
  const id = options.id ?? "";
  return id !== "" ? id : state.autoId;
}

/** A document-unique prefix, `ui-kit-attached-tabs-<seed or number>`. */
function generatedId(options: PrimitiveAttachedTabsOptions): string {
  const seed = options.idSeed ?? "";
  return seed === ""
    ? createInstanceId("attached-tabs")
    : `ui-kit-attached-tabs-${seed}`;
}

/** The host's id when it gave one, else the generated one. */
function idFor(hostId: string | undefined, generated: string): string {
  return hostId !== undefined && hostId !== "" ? hostId : generated;
}

export const attachedTabsPrimitive = definePrimitive<
  PrimitiveAttachedTabsOptions,
  PrimitiveAttachedTabsState,
  PrimitiveAttachedTabsApi
>({
  name: "attached-tabs",
  defaults: {
    defaultValue: "",
    orientation: "horizontal",
    activationMode: "automatic",
    items: [],
    id: "",
    idSeed: "",
  },
  options: {
    value: "string",
    defaultValue: "string",
    orientation: "string",
    activationMode: "string",
    items: "value",
    id: "id",
    idSeed: "id",
    onChange: "callback",
    onValueChange: "callback",
  },
  controlled: ["value"],
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => ({
    focused: "",
    autoId: generatedId(options),
  }),
  api: ({ get, set, options, emit }) => {
    const prefix = (): string => prefixOf(get(), options());
    const itemAt = (index: number): PrimitiveAttachedTabsItem | undefined =>
      itemsOf(options())[index];

    const select = (value: string): void => {
      const current = options();
      const item = itemsOf(current).find((entry) => entry.value === value);
      if (item === undefined || item.disabled === true) {
        return;
      }
      const previous = activeOf(current);
      if (get().focused !== value) {
        set({ focused: value });
      }
      if (previous !== value) {
        emit("onChange", value);
      }
    };

    return {
      selectedValue() {
        return activeOf(options());
      },
      select,
      setFocus(value) {
        const item = itemsOf(options()).find((entry) => entry.value === value);
        if (item === undefined || item.disabled === true) {
          return;
        }
        if (get().focused !== value) {
          set({ focused: value });
        }
      },
      focusValue() {
        return tabStopOf(options(), get().focused) ?? "";
      },
      stepFocus(delta) {
        const current = options();
        const enabled = itemsOf(current).filter((item) => item.disabled !== true);
        if (enabled.length === 0) {
          return;
        }
        const index = enabled.findIndex(
          (item) => item.value === tabStopOf(current, get().focused),
        );
        const target =
          index === -1
            ? enabled[delta > 0 ? 0 : enabled.length - 1]
            : enabled[(index + delta + enabled.length) % enabled.length];
        if (target !== undefined) {
          set({ focused: target.value });
        }
      },
      edgeFocus(to) {
        const enabled = itemsOf(options()).filter((item) => item.disabled !== true);
        const target = to === "first" ? enabled[0] : enabled[enabled.length - 1];
        if (target !== undefined) {
          set({ focused: target.value });
        }
      },
      tabId(index) {
        return idFor(itemAt(index)?.id, prefix() + "-tab-" + index);
      },
      panelId(index) {
        return idFor(itemAt(index)?.panel?.id, prefix() + "-panel-" + index);
      },
    };
  },
  slots: (state, options) => {
    const items = itemsOf(options);
    const orientation = options.orientation ?? "horizontal";
    const prefix = prefixOf(state, options);

    const itemAt = (index: number | undefined): PrimitiveAttachedTabsItem | undefined =>
      index === undefined ? undefined : items[index];

    const selectedOf = (): string | undefined => activeOf(options);
    const stopOf = (current: PrimitiveAttachedTabsState): string | undefined =>
      tabStopOf(options, current.focused);

    /** The tab's id: the host's own when it wrote one, else the generated one. */
    const tabIdOf = (item: PrimitiveAttachedTabsItem, index: number): string =>
      idFor(item.id, prefix + "-tab-" + index);
    const panelIdOf = (item: PrimitiveAttachedTabsItem, index: number): string =>
      idFor(item.panel?.id, prefix + "-panel-" + index);

    return {
      root: {
        tag: "div",
        state: (current: PrimitiveAttachedTabsState) => ({
          orientation,
          activationMode: options.activationMode ?? "automatic",
          selected: selectedOf() ?? "",
          focusValue: stopOf(current) ?? "",
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-orientation": orientation,
        }),
      },
      list: {
        tag: "div",
        role: "tablist",
        state: (current: PrimitiveAttachedTabsState) => ({
          orientation,
          selected: selectedOf() ?? "",
          focusValue: stopOf(current) ?? "",
        }),
        attrs: (): Record<string, AttrValue> => ({
          role: "tablist",
          // Unlike the view-based component, the attach layer always writes the
          // orientation: the markup it augments has no default the reader can
          // infer, and the existing Attachable writes both values.
          "aria-orientation": orientation,
        }),
      },
      tab: {
        tag: "button",
        role: "tab",
        when: (_current, _options, address) => itemAt(address.index) !== undefined,
        state: (_current, _options, address) => {
          const item = itemAt(address.index);
          if (item === undefined || address.index === undefined) {
            return {};
          }
          const selected = item.value === selectedOf();
          return {
            value: item.value,
            index: address.index,
            disabled: item.disabled === true,
            selected,
            state: selected ? "active" : "inactive",
          };
        },
        attrs: (current, _options, address) => {
          const item = itemAt(address.index);
          if (item === undefined || address.index === undefined) {
            return {};
          }
          const selected = item.value === selectedOf();
          const attrs: Record<string, AttrValue> = {
            role: "tab",
            "aria-selected": selected ? "true" : "false",
            "aria-disabled": item.disabled === true ? "true" : undefined,
            "data-state": selected ? "active" : "inactive",
            tabindex: stopOf(current) === item.value ? "0" : "-1",
            "aria-controls":
              item.panel === undefined ? undefined : panelIdOf(item, address.index),
          };
          // A key, not an undefined value: the bridge leaves the host's own id
          // alone, while an undefined value would remove it.
          if (item.id === undefined || item.id === "") {
            attrs["id"] = tabIdOf(item, address.index);
          }
          return attrs;
        },
      },
      panel: {
        tag: "div",
        role: "tabpanel",
        when: (_current, _options, address) => itemAt(address.index)?.panel !== undefined,
        state: (_current, _options, address) => {
          const item = itemAt(address.index);
          if (item === undefined) {
            return {};
          }
          const selected = item.value === selectedOf();
          return {
            value: item.value,
            index: address.index,
            selected,
            state: selected ? "active" : "inactive",
          };
        },
        attrs: (_current, _options, address) => {
          const item = itemAt(address.index);
          if (item === undefined || address.index === undefined || item.panel === undefined) {
            return {};
          }
          const selected = item.value === selectedOf();
          const attrs: Record<string, AttrValue> = {
            role: "tabpanel",
            "aria-labelledby": tabIdOf(item, address.index),
            "data-state": selected ? "active" : "inactive",
            // `hidden` is the honest state for an inactive panel: it keeps its
            // content out of the accessibility tree and out of the tab order.
            hidden: selected ? undefined : "",
          };
          // A key, not an undefined value: the host's own panel id stays.
          if (item.panel.id === undefined || item.panel.id === "") {
            attrs["id"] = panelIdOf(item, address.index);
          }
          return attrs;
        },
      },
    };
  },
});
