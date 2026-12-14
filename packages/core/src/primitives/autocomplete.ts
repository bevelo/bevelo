// An autocomplete on the headless kernel.
//
// The primitive owns two facts, the committed value and the field's text, each
// with a controlled prop that wins while it is present. It also owns the
// open/closed state, the highlighted
// suggestion and the filter. Everything else is a part:
//
//   root          the field's box: `data-state`, `data-disabled` and the key
//                 handler every field key bubbles through.
//   label         the visible `<label>`, present only when the host asked for it
//                 and gave text.
//   input         the `role=combobox` field: `aria-expanded`, `aria-controls`,
//                 `aria-activedescendant`, the live text and the input/focus
//                 listeners.
//   trigger       the optional show/hide button. It stays out of the tab order.
//   clear         the optional clear button, present while there is something to
//                 clear.
//   popup         the suggestion box. It stays mounted (its id is the input's
//                 `aria-controls`) and is `hidden` while closed.
//   loading       the status row shown instead of suggestions while loading.
//   empty         the status row shown when nothing matches.
//   listbox       the `role=listbox` wrapper around the rows.
//   option        one `role=option` row, addressed by `{ index }`.
//   option-icon   the row's icon box, present when the host gave an icon for
//                 that suggestion.
//   option-label  the row's text box.
//
// Three decisions shape the state:
//
// 1. Text and value are separate facts. Typing changes the text (and is reported
//    through `onInput`); choosing a suggestion changes both (reported through
//    `onChange`) and, when the text is not controlled, fills the field with it.
// 2. After a choice the text equals the value, so the filter switches to "show
//    everything" rather than filtering by the value that was just picked.
// 3. `value` and `query` are controlled by presence: a present prop is the
//    truth, an absent one leaves the state to the primitive. A controlled value
//    that arrives *changed* also resets the text. A re-render with the same
//    value does not reset text the user is typing into.
//
// The DOM facts the kernel has no element for stay with the adapter:
// focusing the field, keeping the input's `value` property in line with
// a controlled text, and closing on `focusout`. The primitive publishes the
// intent — `state.focusRequest` bumps when a gesture would have focused the
// field — and the adapter performs it.
//
// @stable

import { definePrimitive } from "../primitive";
import { inputKeyStroke, preventInputDefault } from "../kernel/input";
import { bindAutocompleteInput, bindAutocompleteRoot } from "../bindings/list-popup-behavior";
import type { AttrValue } from "../description";
import { listIntent, moveTarget } from "../foundation/lists";
import type { ListStep } from "../foundation/lists";
import {
  defaultAutocompleteFilter,
  filterOptions,
} from "./autocomplete-logic";
import type { AutocompleteFilter } from "./autocomplete-logic";

/** One instance's id source when the host gives none and no adapter seed arrives. */
let instanceCounter = 0;

export type PrimitiveAutocompleteOptions = {
  /** A present value makes the field's value controlled. */
  value?: string | undefined;
  /** The value before the host controls it. */
  defaultValue?: string | undefined;
  /** A present value makes the field's text controlled. */
  query?: string | undefined;
  /** The suggestions, in the order the host wants them. */
  options?: readonly string[] | undefined;
  /** The field's accessible name. */
  label?: string | undefined;
  /** Renders a visible `<label>` for the field. */
  showLabel?: boolean | undefined;
  /** Renders the trigger button that opens and closes the suggestions. */
  trigger?: boolean | undefined;
  /**
   * Icons for suggestions, keyed by the suggestion's text. The kernel has no
   * content, so only presence is read here: the adapter renders the host's
   * content inside the `option-icon` part.
   */
  optionIcons?: Readonly<Record<string, unknown>> | undefined;
  /** Disables typing, opening and selection. */
  disabled?: boolean | undefined;
  /** Shows a loading status instead of suggestions. */
  loading?: boolean | undefined;
  /** Reports a committed value. */
  onChange?: ((value: string) => void) | undefined;
  /** Reports every keystroke, including text the host controls. */
  onInput?: ((query: string) => void) | undefined;
  /** Overrides the case-insensitive substring match. */
  filter?: AutocompleteFilter | undefined;
  /** Id prefix for the field, popup and listbox; generated when absent. */
  id?: string | undefined;
  /** The adapter's stable id seed, used when `id` is absent, so SSR ids match. */
  idSeed?: string | undefined;
};

export type PrimitiveAutocompleteState = {
  /** Whether the suggestion list is showing. */
  open: boolean;
  /** The uncontrolled value; the `value` prop wins while it is present. */
  internalValue: string;
  /** The uncontrolled text; the `query` prop wins while it is present. */
  internalText: string;
  /** The suggestion the keyboard highlight is on, matched by its text. */
  active: string | undefined;
  /**
   * The last `value` prop seen. A re-render with the same value is not a change,
   * so it must not reset text the user is typing into.
   */
  lastValueProp: string | undefined;
  /** This instance's id prefix. */
  instanceId: string;
  /**
   * Bumped when a gesture would have focused the field. The adapter performs
   * the focus; the kernel has no element.
   */
  focusRequest: number;
};

/** The imperative surface an adapter exposes. */
export type PrimitiveAutocompleteApi = {
  /** The committed value, controlled or internal. */
  value(): string;
  /** The text currently in the field. */
  text(): string;
  isOpen(): boolean;
  open(): void;
  close(): void;
  /** Commits a value exactly as choosing it from the list would. */
  setValue(value: string): void;
  /** The suggestions the current text leaves, in host order. */
  visible(): readonly string[];
  /** Empties the field and the value, as the clear control does. */
  clear(): void;
  /** Opens a closed popup or closes an open one, as the trigger does. */
  toggle(): void;
  /** One step of the keyboard model, as the root's key handler reads it. */
  move(step: ListStep): void;
  /** Commits the highlighted suggestion, as Enter does. */
  commit(): void;
  /** Records typed text and reports it, as the field's input event does. */
  typeText(text: string): void;
  /** Commits one suggestion, as clicking its row does. */
  select(option: string): void;
  /** The active suggestion's text, or undefined when no row is highlighted. */
  activeOption(): string | undefined;
  /** The field's id. */
  inputId(): string;
  /** The listbox's id, the input's `aria-controls` target. */
  listboxId(): string;
  /** The popup's id, the input's `aria-controls` target. */
  popupId(): string;
  /** The visible label's id, when the host asked for the label. */
  labelId(): string;
  /** One suggestion row's id, the input's `aria-activedescendant` target. */
  optionId(index: number): string;
};

/**
 * Resolves a part's id from the instance's prefix.
 *
 * The kernel writes the ids because they are a relationship between parts, not a
 * DOM fact: the input names the popup, the listbox and the active row, and all
 * of them derive from one prefix so a host can pass a stable one.
 */
function idsOf(state: PrimitiveAutocompleteState): {
  input: string;
  listbox: string;
  popup: string;
  label: string;
  option: (index: number) => string;
} {
  const prefix = state.instanceId;
  return {
    input: prefix + "-input",
    listbox: prefix + "-listbox",
    popup: prefix + "-popup",
    label: prefix + "-label",
    option: (index) => prefix + "-option-" + String(index),
  };
}

/** The text the field shows: the controlled prop first. */
function textOf(
  state: PrimitiveAutocompleteState,
  options: PrimitiveAutocompleteOptions,
): string {
  return options.query ?? state.internalText;
}

/** The value the field commits: the controlled prop first. */
function valueOf(
  state: PrimitiveAutocompleteState,
  options: PrimitiveAutocompleteOptions,
): string {
  return options.value ?? state.internalValue;
}

/**
 * What the field is searching for.
 *
 * After a choice the text is the value; filtering by it would show the one row
 * the user just picked, so the filter opens up instead.
 */
function searchTextOf(
  state: PrimitiveAutocompleteState,
  options: PrimitiveAutocompleteOptions,
): string {
  const text = textOf(state, options);
  return text === valueOf(state, options) ? "" : text;
}

let cachedAutoOptions: readonly string[] | undefined;
let cachedAutoSearch: string | undefined;
let cachedAutoFilter: PrimitiveAutocompleteOptions["filter"] | undefined;
let cachedAutoVisible: readonly string[] | undefined;

/** The suggestions the current text leaves, in host order. */
function visibleOf(
  state: PrimitiveAutocompleteState,
  options: PrimitiveAutocompleteOptions,
): readonly string[] {
  const rawOptions = options.options ?? [];
  const searchText = searchTextOf(state, options);
  const filter = options.filter;
  if (
    cachedAutoVisible !== undefined &&
    cachedAutoOptions === rawOptions &&
    cachedAutoSearch === searchText &&
    cachedAutoFilter === filter
  ) {
    return cachedAutoVisible;
  }
  const result = filterOptions(rawOptions, searchText, filter ?? defaultAutocompleteFilter);
  cachedAutoOptions = rawOptions;
  cachedAutoSearch = searchText;
  cachedAutoFilter = filter;
  cachedAutoVisible = result;
  return result;
}

let cachedAutoActiveList: readonly string[] | undefined;
let cachedAutoActiveId: string | undefined;
let cachedAutoActiveIndex = -1;

/** The highlighted row's index in `visible`, or -1 when nothing is highlighted. */
function activeIndexOf(
  visible: readonly string[],
  active: string | undefined,
): number {
  if (active === undefined) {
    return -1;
  }
  if (cachedAutoActiveList === visible && cachedAutoActiveId === active) {
    return cachedAutoActiveIndex;
  }
  const idx = visible.indexOf(active);
  cachedAutoActiveList = visible;
  cachedAutoActiveId = active;
  cachedAutoActiveIndex = idx;
  return idx;
}

/** The visible label's text. */
function labelTextOf(options: PrimitiveAutocompleteOptions): string {
  return options.label ?? "";
}

/** Whether this part's suggestion has an icon the adapter can place. */
function hasIcon(
  options: PrimitiveAutocompleteOptions,
  option: string,
): boolean {
  const icons = options.optionIcons;
  return icons !== undefined && Object.prototype.hasOwnProperty.call(icons, option);
}

export const autocompletePrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveAutocompleteOptions,
  PrimitiveAutocompleteState,
  PrimitiveAutocompleteApi
>({
  name: "autocomplete",
  defaults: {
    defaultValue: "",
    options: [],
    label: "",
    showLabel: false,
    trigger: false,
    disabled: false,
    loading: false,
    id: "",
    idSeed: "",
  },
  options: {
    value: "value",
    defaultValue: "value",
    query: "string",
    options: "value",
    label: "string",
    showLabel: "boolean",
    trigger: "boolean",
    optionIcons: "value",
    disabled: "boolean",
    loading: "boolean",
    onChange: "callback",
    onInput: "callback",
    filter: "callback",
    id: "id",
    idSeed: "id",
  },
  live: ["active"],
  state: (options) => {
    const initialValue = options.value ?? options.defaultValue ?? "";
    const seed = options.id ?? "";
    const adapterSeed = options.idSeed ?? "";
    return {
      open: false,
      internalValue: initialValue,
      internalText: options.query ?? initialValue,
      active: undefined,
      lastValueProp: options.value,
      instanceId:
        seed !== ""
          ? seed
          : adapterSeed !== ""
            ? adapterSeed
            : `autocomplete-${(instanceCounter += 1)}`,
      focusRequest: 0,
    };
  },
  // Only a *changed* controlled value is a transition. A host re-rendering with
  // the same value must not reset text the user is typing into, and an accepted
  // choice must not be undone by the adapter's next update.
  sync: (options, state) => {
    const partial: Partial<PrimitiveAutocompleteState> = {};
    if (options.value !== undefined) {
      if (options.value !== state.lastValueProp) {
        partial.internalValue = options.value;
        partial.internalText = options.value;
        partial.lastValueProp = options.value;
      }
    } else if (state.lastValueProp !== undefined) {
      // The host dropped control; the internal value keeps whatever it was.
      partial.lastValueProp = undefined;
    }
    return Object.keys(partial).length === 0 ? undefined : partial;
  },
  api: ({ get, set, options, emit, notify }) => {
    const text = (): string => textOf(get(), options());
    const value = (): string => valueOf(get(), options());
    const visible = (): readonly string[] => visibleOf(get(), options());
    const isOpen = (): boolean => get().open;
    const activeIndex = (): number => activeIndexOf(visible(), get().active);

    const requestFocus = (): void => {
      set({ focusRequest: get().focusRequest + 1 });
    };

    const open = (): void => {
      if (options().disabled === true || get().open) {
        return;
      }
      set({ open: true });
    };

    const close = (): void => {
      if (!get().open) {
        return;
      }
      set({ active: undefined, open: false });
    };

    const select = (option: string): void => {
      if (options().disabled === true) {
        return;
      }
      set({
        active: undefined,
        open: false,
        internalValue: option,
        internalText: option,
      });
      emit("onChange", option);
    };

    return {
      value,
      text,
      isOpen,
      open,
      close,
      setValue: select,
      visible,
      select,
      activeOption: () => get().active,
      clear() {
        if (options().disabled === true) {
          return;
        }
        set({
          internalValue: "",
          internalText: "",
          open: false,
          active: undefined,
          focusRequest: get().focusRequest + 1,
        });
        // An empty text is the autocomplete's cleared state, so it reports the
        // empty string like any other choice — and the field's own input event.
        emit("onChange", "");
        emit("onInput", "");
      },
      toggle() {
        if (options().disabled === true) {
          return;
        }
        if (get().open) {
          close();
        } else {
          open();
        }
        requestFocus();
      },
      move(step) {
        if (options().disabled === true) {
          return;
        }
        const list = visible();
        if (list.length === 0) {
          return;
        }
        if (!get().open) {
          set({ open: true });
        }
        const rows = list.map((option) => ({ id: option }));
        const target = moveTarget(rows, get().active ?? null, step, { wrap: false });
        if (target !== null) {
          set({ active: target });
        }
      },
      commit() {
        const list = visible();
        const index = activeIndex();
        const candidate = index === -1 ? undefined : list[index];
        if (candidate !== undefined) {
          select(candidate);
        }
      },
      typeText(next) {
        if (options().disabled === true) {
          return;
        }
        // The state records the text even when the query prop controls it: the
        // record is the uncontrolled fallback, and the parts read the prop first.
        set({ internalText: next, open: true, active: undefined });
        emit("onInput", next);
        const query = options().query;
        if (query !== undefined && query !== next) {
          notify();
        }
      },
      inputId: () => idsOf(get()).input,
      listboxId: () => idsOf(get()).listbox,
      popupId: () => idsOf(get()).popup,
      labelId: () => idsOf(get()).label,
      optionId: (index) => idsOf(get()).option(index),
    };
  },
  slots: (state, options) => {
    const ids = idsOf(state);
    const label = labelTextOf(options);
    const disabled = options.disabled === true;

    /** The state a row part receives; the adapter reads the suggestion's text. */
    const rowState = (
      current: PrimitiveAutocompleteState,
      _options: PrimitiveAutocompleteOptions,
      at: { readonly index?: number },
    ): Record<string, unknown> => {
      const list = visibleOf(current, options);
      const index = at.index ?? 0;
      const option = list[index] ?? "";
      const highlighted = index === activeIndexOf(list, current.active);
      return {
        option,
        index,
        active: highlighted,
        selected: highlighted,
        value: option,
      };
    };

    return {
      root: {
        tag: "div",
        state: (current) => ({
          open: current.open,
          disabled,
          state: current.open ? "open" : "closed",
          text: textOf(current, options),
          value: valueOf(current, options),
          active: current.active,
        }),
        attrs: (current) => ({
          "data-part": "root",
          "data-slot": "autocomplete",
          "data-state": current.open ? "open" : "closed",
          "data-disabled": disabled ? "" : undefined,
        }),
        on: (_current, _options, ctx) => ({
          keydown: (event) => {
            const stroke = inputKeyStroke(event);
            if (stroke === undefined || disabled) {
              return;
            }
            const key = stroke.key;
            const isOpenNow = ctx.api.isOpen();
            // Home and End belong to the text caret while the popup is closed;
            // only an open list has options for them to jump between.
            const intent = listIntent(stroke, { homeEnd: isOpenNow });
            if (intent === undefined) {
              if (key === "Escape" || key === "Esc") {
                ctx.api.close();
                preventInputDefault(event);
              }
              return;
            }
            if (intent.kind === "type") {
              // The field types it.
              return;
            }
            if (intent.kind === "activate") {
              if (key === " " || key === "Spacebar") {
                // A space in the field is a space in the text being searched.
                return;
              }
              preventInputDefault(event);
              ctx.api.commit();
              return;
            }
            // A move. Closed, only an arrow has a list to move through: Home,
            // End and the page keys stay the caret's until the popup opens.
            if (!isOpenNow && key !== "ArrowDown" && key !== "ArrowUp") {
              return;
            }
            preventInputDefault(event);
            ctx.api.move(intent.step);
          },
        }),
        bind: (el, ctx) => bindAutocompleteRoot(el, ctx),
      },
      label: {
        tag: "label",
        when: () => (options.showLabel === true) && label !== "",
        state: () => ({ label }),
        attrs: (_current) => ({
          id: ids.label,
          for: ids.input,
          "data-part": "label",
          "data-slot": "autocomplete-label",
          "data-disabled": disabled ? "" : undefined,
        }),
      },
      input: {
        tag: "input",
        role: "combobox",
        state: (current) => ({
          text: textOf(current, options),
          value: valueOf(current, options),
          open: current.open,
          disabled,
        }),
        attrs: (current) => {
          return {
            id: ids.input,
            type: "text",
            role: "combobox",
            value: textOf(current, options),
            disabled: disabled ? true : undefined,
            "aria-disabled": disabled ? "true" : undefined,
            "aria-label": label === "" ? undefined : label,
            "aria-expanded": current.open ? "true" : "false",
            "aria-controls": ids.popup,
            "aria-autocomplete": "list",
            autocomplete: "off",
            spellcheck: false,
            "data-part": "input",
            "data-slot": "autocomplete-input",
          };
        },
        live: (current, opts) => {
          const list = visibleOf(current, opts);
          const index = activeIndexOf(list, current.active);
          return {
            "aria-activedescendant":
              current.open && index !== -1 ? idsOf(current).option(index) : undefined,
          };
        },
        on: (_current, _options, ctx) => ({
          input: (event) => {
            const target = event.target as { readonly value?: unknown } | null;
            const next = target?.value;
            if (typeof next !== "string" || disabled) {
              return;
            }
            ctx.api.typeText(next);
          },
          focus: () => {
            ctx.api.open();
          },
        }),
        bind: (el, ctx) => bindAutocompleteInput(el, ctx),
      },
      trigger: {
        tag: "button",
        when: () => options.trigger === true,
        state: (current) => ({
          open: current.open,
          state: current.open ? "open" : "closed",
          disabled,
        }),
        attrs: (current) => ({
          type: "button",
          tabindex: -1,
          "aria-label":
            label === ""
              ? "Show suggestions"
              : `Show ${label} suggestions`,
          "aria-expanded": current.open ? "true" : "false",
          "aria-controls": ids.popup,
          disabled: disabled ? true : undefined,
          "data-part": "trigger",
          "data-slot": "autocomplete-trigger",
          "data-state": current.open ? "open" : "closed",
          "data-disabled": disabled ? "" : undefined,
        }),
        on: (_current, _options, ctx) => ({
          click: () => {
            ctx.api.toggle();
          },
        }),
      },
      clear: {
        tag: "button",
        when: (current) =>
          !disabled && (valueOf(current, options) !== "" || textOf(current, options) !== ""),
        attrs: () => ({
          type: "button",
          tabindex: -1,
          "aria-label": "Clear",
          "data-part": "clear",
          "data-slot": "autocomplete-clear",
        }),
        on: (_current, _options, ctx) => ({
          click: () => {
            ctx.api.clear();
          },
        }),
      },
      popup: {
        tag: "div",
        state: (current) => ({
          open: current.open,
          state: current.open ? "open" : "closed",
        }),
        attrs: (current) => ({
          id: ids.popup,
          "data-part": "popup",
          "data-slot": "autocomplete-content",
          "data-state": current.open ? "open" : "closed",
          hidden: current.open ? undefined : true,
        }),
        on: () => ({
          // Keeps focus in the field when a suggestion is pressed, so the click
          // that follows is not preceded by a blur that closes the popup out
          // from under the pointer.
          pointerdown: (event) => {
            preventInputDefault(event);
          },
        }),
      },
      loading: {
        tag: "div",
        role: "status",
        when: (current) => current.open && options.loading === true,
        attrs: () => ({
          role: "status",
          "data-part": "loading",
          "data-slot": "autocomplete-status",
        }),
      },
      empty: {
        tag: "div",
        role: "status",
        when: (current) =>
          current.open &&
          options.loading !== true &&
          visibleOf(current, options).length === 0,
        attrs: () => ({
          role: "status",
          "data-part": "empty",
          "data-slot": "autocomplete-empty",
        }),
      },
      listbox: {
        tag: "div",
        role: "listbox",
        when: (current) =>
          current.open &&
          options.loading !== true &&
          visibleOf(current, options).length > 0,
        attrs: () => ({
          id: ids.listbox,
          role: "listbox",
          "aria-label":
            label === "" ? "Suggestions" : label + " suggestions",
          "data-slot": "autocomplete-list",
        }),
      },
      option: {
        tag: "div",
        role: "option",
        selects: (current, opts, address) => {
          const list = visibleOf(current, opts);
          const index = address.index ?? 0;
          return [
            current.open,
            opts.loading === true,
            list[index],
            index,
            current.instanceId,
          ];
        },
        when: (current, _options, address) => {
          if (!current.open || options.loading === true) {
            return false;
          }
          const index = address.index ?? 0;
          return index >= 0 && index < visibleOf(current, options).length;
        },
        state: rowState,
        attrs: (current, _options, address) => {
          const list = visibleOf(current, options);
          const index = address.index ?? 0;
          const option = list[index] ?? "";
          return {
            id: ids.option(index),
            role: "option",
            "data-value": option,
            "data-part": "option",
            "data-slot": "autocomplete-item",
          };
        },
        live: (current, opts, address) => {
          const list = visibleOf(current, opts);
          const index = address.index ?? 0;
          const highlighted = index === activeIndexOf(list, current.active);
          return {
            "aria-selected": highlighted ? "true" : "false",
            "data-active": highlighted ? "" : undefined,
            "data-highlighted": highlighted ? "" : undefined,
          };
        },
        on: (_current, _options, ctx, address) => ({
          click: () => {
            const index = address.index ?? 0;
            const list = ctx.api.visible();
            const option = list[index];
            if (option !== undefined) {
              ctx.api.select(option);
            }
          },
        }),
      },
      "option-icon": {
        tag: "span",
        when: (current, _options, address) => {
          if (!current.open || options.loading === true) {
            return false;
          }
          const index = address.index ?? 0;
          const option = visibleOf(current, options)[index];
          return option !== undefined && hasIcon(options, option);
        },
        state: rowState,
        attrs: () => ({
          "data-part": "icon",
          "data-slot": "autocomplete-item-icon",
          "aria-hidden": "true",
        }),
      },
      "option-label": {
        tag: "span",
        when: (current, _options, address) => {
          if (!current.open || options.loading === true) {
            return false;
          }
          const index = address.index ?? 0;
          return index < visibleOf(current, options).length;
        },
        state: rowState,
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "label",
          "data-slot": "autocomplete-item-text",
        }),
      },
    };
  },
  agent: {
    actions: {
      open: {},
      close: {},
      toggle: {},
      setValue: { args: { value: "string" } },
      select: { args: { option: "string" } },
      clear: {},
      typeText: { args: { text: "string" } },
    },
    contract: ({ api }) => ({
      state: () => api.value(),
      restore: (value) => {
        api.setValue(value);
        return true;
      },
    }),
  },
});
