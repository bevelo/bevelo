// The composed Combobox on Vue: the host writes the markup with these parts and
// `Combobox` (given a default slot or `items`) provides the behavior they share.
// `createComboboxCompound` from core owns the selection, the query, the
// highlight and the registered rows; this file renders the parts and routes
// their gestures into it.
//
// The parts read the shared object through `inject`, so they can sit anywhere
// under the root: inside a host layout, a `v-for`, or another component.
//
// @stable — follows semver.

import {
  computed,
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  useId,
  watch,
} from "vue";
import type { InjectionKey, PropType, Ref, SlotsType, VNodeChild } from "vue";
import { comboboxMatchSegments, comboboxValueText, createComboboxCompound, createDetails } from "@bevelo/core";
import type {
  ComboboxCompound,
  ComboboxCompoundApi,
  ComboboxFilterSpec,
  ComboboxItemState,
  ComboboxMatchSegment,
  ComboboxReport,
} from "@bevelo/core";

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

/** The imperative surface `Combobox` exposes as `api` in its composed form. */
export type ComboboxCompoundHandle = ComboboxCompoundApi;

interface Scope {
  readonly compound: ComboboxCompound;
  /** Bumped on every change, so a part's render re-reads the shared object. */
  readonly version: Ref<number>;
  readonly status: () => string;
  readonly items: () => ComboboxListData;
}

/** The list a part outside a root receives: one identity, not a new array. */
const NO_ITEMS: ComboboxListData = [];

const SCOPE: InjectionKey<Scope> = Symbol("bevelo.combobox");
const ITEM: InjectionKey<{ readonly value: string; readonly label: () => string; readonly selected: () => boolean }> =
  Symbol("bevelo.combobox.item");
const CHIP: InjectionKey<{ readonly value: () => string | undefined }> = Symbol("bevelo.combobox.chip");
const GROUP: InjectionKey<string> = Symbol("bevelo.combobox.group");

function useScope(): Scope | undefined {
  const scope = inject(SCOPE, undefined);
  void scope?.version.value;
  return scope;
}

/** What the root reads from `Combobox`'s props. */
export interface ComboboxCompoundRootProps {
  readonly modelValue?: unknown;
  readonly value?: unknown;
  readonly defaultValue?: unknown;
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
  readonly filter?: unknown;
}

type Emit = (event: string, ...args: unknown[]) => void;

/**
 * The composed root's setup: creates the shared object, provides it, exposes
 * its api and returns the render function for the root element.
 */
export function setupComboboxCompound(
  props: ComboboxCompoundRootProps,
  emit: Emit,
  attrs: Record<string, unknown>,
  slots: { default?: () => VNodeChild },
  expose: (exposed: Record<string, unknown>) => void,
): () => VNodeChild {
  const id = `bevelo-combobox-${useId().replace(/[^a-zA-Z0-9_-]/gu, "")}`;
  const version = ref(0);
  const multiple = (): boolean => props.multiple === true;
  const controlledValue = (): string | readonly string[] | null | undefined => {
    const given = props.modelValue !== undefined ? props.modelValue : props.value;
    return given as string | readonly string[] | null | undefined;
  };
  const onReport = (report: ComboboxReport): void => {
    switch (report.kind) {
      case "value": {
        const value = multiple() ? [...report.values] : report.values[0];
        emit("change", value, createDetails({ reason: report.reason, source: "programmatic" }));
        emit("update:modelValue", value);
        emit("update:value", value);
        break;
      }
      case "open":
        emit("openChange", report.open, createDetails({ reason: report.reason, source: "programmatic" }));
        emit("update:open", report.open);
        break;
      case "query":
        emit("input", report.query);
        emit("update:inputValue", report.query);
        break;
      case "highlight":
        emit("highlight", report.value, { index: report.index });
        break;
    }
  };
  const compound = createComboboxCompound({
    id,
    init: {
      defaultValue: props.defaultValue as string | readonly string[] | null | undefined,
      defaultOpen: props.defaultOpen,
      defaultQuery: props.defaultQuery,
      multiple: props.multiple,
      itemToLabel: props.itemToLabel,
    },
    read: () => ({
      value: controlledValue(),
      open: props.open,
      inputValue: props.inputValue,
      multiple: props.multiple,
      maxSelected: props.maxSelected,
      allowCustomValue: props.allowCustomValue,
      disabled: props.disabled,
      readOnly: props.readOnly,
      loop: props.loop,
      itemToLabel: props.itemToLabel,
      filter: props.filter as ComboboxFilterSpec | undefined,
    }),
    onReport,
  });
  const unsubscribe = compound.subscribe(() => {
    version.value++;
  });
  onBeforeUnmount(unsubscribe);
  const root = shallowRef<HTMLElement | null>(null);
  const api = compound.api(() => root.value?.ownerDocument.getElementById(compound.inputId)?.focus());
  expose({ api });
  provide(SCOPE, {
    compound,
    version,
    status: () => props.status ?? "idle",
    items: () => (compound.query().trim() === "" && props.emptyItems !== undefined ? props.emptyItems : (props.items ?? [])),
  });

  const onKeydown = (event: KeyboardEvent): void => {
    if (compound.key(event.key)) event.preventDefault();
  };

  return () => {
    void version.value;
    return h(
      "div",
      {
        ...attrs,
        ref: root,
        "data-slot": "combobox",
        "aria-label": props.label || undefined,
        ...(props.disabled ? { "data-disabled": "" } : {}),
        ...(props.readOnly ? { "data-readonly": "" } : {}),
        onKeydown,
      },
      [slots.default?.()],
    );
  };
}

/** The text field: typing filters the rows and opens the panel. */
export const ComboboxInput = defineComponent({
  name: "ComboboxInput",
  setup() {
    const scope = inject(SCOPE, undefined);
    return () => {
      void scope?.version.value;
      if (scope === undefined) return h("input", { type: "text", "data-part": "input" });
      const { compound } = scope;
      return h("input", {
        type: "text",
        role: "combobox",
        id: compound.inputId,
        "data-part": "input",
        "aria-expanded": compound.isOpen() ? "true" : "false",
        "aria-controls": compound.listId,
        "aria-autocomplete": "list",
        "aria-activedescendant": compound.activeId(),
        disabled: compound.disabled(),
        readonly: compound.readOnly(),
        value: compound.query(),
        onInput: (event: Event) => {
          compound.dispatch({ type: "type", text: (event.target as HTMLInputElement).value });
          const input = event.target as HTMLInputElement;
          if (input.value !== compound.query()) input.value = compound.query();
        },
      });
    };
  },
});

/** A button that opens and closes the panel. The slot receives `{ open, disabled }`. */
export const ComboboxTrigger = defineComponent({
  name: "ComboboxTrigger",
  slots: Object as SlotsType<{ default?: (state: { readonly open: boolean; readonly disabled: boolean }) => VNodeChild }>,
  setup(_props, { slots }) {
    const scope = inject(SCOPE, undefined);
    return () => {
      void scope?.version.value;
      const open = scope?.compound.isOpen() ?? false;
      const disabled = scope?.compound.disabled() ?? false;
      return h(
        "button",
        {
          type: "button",
          "data-part": "trigger",
          tabindex: -1,
          "aria-expanded": open ? "true" : "false",
          "aria-controls": scope?.compound.listId,
          disabled,
          onClick: () => scope?.compound.dispatch({ type: "open", open: !open, reason: "imperative" }),
        },
        [slots.default?.({ open, disabled })],
      );
    };
  },
});

/** A button that clears the selection and the typed text. */
export const ComboboxClear = defineComponent({
  name: "ComboboxClear",
  setup(_props, { slots }) {
    const scope = inject(SCOPE, undefined);
    return () => {
      void scope?.version.value;
      return h(
        "button",
        {
          type: "button",
          "data-part": "clear",
          disabled: (scope?.compound.disabled() ?? false) || (scope?.compound.readOnly() ?? false),
          onClick: () => scope?.compound.dispatch({ type: "clear" }),
        },
        [slots.default?.() ?? "×"],
      );
    };
  },
});

/** The field's visible label, tied to the input. */
export const ComboboxLabel = defineComponent({
  name: "ComboboxLabel",
  setup(_props, { slots }) {
    const scope = inject(SCOPE, undefined);
    return () => h("label", { "data-part": "label", for: scope?.compound.inputId }, slots.default?.());
  },
});

/** What the status slot receives. */
export interface ComboboxStatusState {
  readonly status: string;
  readonly loading: boolean;
  readonly count: number;
  readonly query: string;
  readonly empty: boolean;
}

function statusState(scope: Scope | undefined): ComboboxStatusState {
  const count = scope?.compound.matchingCount() ?? 0;
  const status = scope?.status() ?? "idle";
  return { status, loading: status === "loading", count, query: scope?.compound.query() ?? "", empty: count === 0 };
}

/** A polite live region; the slot receives the match count and the loading state. */
export const ComboboxStatus = defineComponent({
  name: "ComboboxStatus",
  slots: Object as SlotsType<{ default?: (state: ComboboxStatusState) => VNodeChild }>,
  setup(_props, { slots }) {
    return () => {
      const scope = useScope();
      return h("div", { role: "status", "aria-live": "polite", "data-part": "status" }, [slots.default?.(statusState(scope))]);
    };
  },
});

/** What the create row's slot receives. */
export interface ComboboxCreateState {
  readonly query: string;
  readonly pending: boolean;
  readonly error: unknown;
}

/**
 * A row offering the typed text. `@create` (or `onCreate`) receives the trimmed
 * text; a returned promise marks the row pending until it settles.
 */
export const ComboboxCreate = defineComponent({
  name: "ComboboxCreate",
  props: {
    minLength: { type: Number, default: 1 },
    onCreate: { type: Function as PropType<(query: string) => unknown>, required: false },
  },
  slots: Object as SlotsType<{ default?: (state: ComboboxCreateState) => VNodeChild }>,
  setup(props, { slots }) {
    const pending = ref(false);
    const error = shallowRef<unknown>(undefined);
    return () => {
      const scope = useScope();
      const query = scope?.compound.query().trim() ?? "";
      if (scope !== undefined && query.length < props.minLength) return null;
      const create = (): void => {
        try {
          const result = props.onCreate?.(query);
          if (result !== null && typeof result === "object" && typeof (result as Promise<unknown>).then === "function") {
            pending.value = true;
            error.value = undefined;
            (result as Promise<unknown>).then(
              () => {
                pending.value = false;
              },
              (reason: unknown) => {
                pending.value = false;
                error.value = reason;
              },
            );
          }
        } catch (reason) {
          error.value = reason;
        }
      };
      return h(
        "div",
        { role: "option", "aria-selected": "false", "data-part": "create", ...(pending.value ? { "aria-busy": "true" } : {}), onClick: create },
        [slots.default?.({ query, pending: pending.value, error: error.value })],
      );
    };
  },
});

/** The panel: rendered while the combobox is open, or always with `keepMounted`. */
export const ComboboxContent = defineComponent({
  name: "ComboboxContent",
  props: { keepMounted: { type: Boolean, default: false } },
  setup(props, { slots }) {
    return () => {
      const scope = useScope();
      const open = scope?.compound.isOpen() ?? true;
      if (!open && !props.keepMounted) return null;
      return h("div", { "data-part": "content", ...(open ? { "data-open": "" } : { hidden: true }) }, slots.default?.());
    };
  },
});

/** What the list's slot receives. */
export interface ComboboxListState {
  readonly items: ComboboxListData;
  readonly highlightedValue: string | undefined;
}

/** The listbox. The slot receives `items` (or `emptyItems` while the query is empty). */
export const ComboboxList = defineComponent({
  name: "ComboboxList",
  slots: Object as SlotsType<{ default?: (state: ComboboxListState) => VNodeChild }>,
  setup(_props, { slots }) {
    return () => {
      const scope = useScope();
      return h(
        "div",
        {
          role: "listbox",
          id: scope?.compound.listId,
          "data-part": "list",
          ...(scope?.compound.multiple() ? { "aria-multiselectable": "true" } : {}),
        },
        [slots.default?.({ items: scope?.items() ?? NO_ITEMS, highlightedValue: scope?.compound.activeValue() })],
      );
    };
  },
});

/** Shown while no row matches the query. The slot receives the status state. */
export const ComboboxEmpty = defineComponent({
  name: "ComboboxEmpty",
  slots: Object as SlotsType<{ default?: (state: ComboboxStatusState) => VNodeChild }>,
  setup(_props, { slots }) {
    return () => {
      const scope = useScope();
      const state = statusState(scope);
      if (scope !== undefined && !state.empty) return null;
      return h("div", { "data-part": "empty" }, [slots.default?.(state)]);
    };
  },
});

/** What the value slot receives. */
export interface ComboboxValueState {
  readonly value: string | readonly string[] | undefined;
  readonly values: readonly string[];
  readonly label: string;
  readonly labels: readonly string[];
  readonly placeholder: boolean;
}

/** The selected labels as text, or the slot's own rendering of them. */
export const ComboboxValue = defineComponent({
  name: "ComboboxValue",
  props: {
    placeholder: { type: String, required: false },
    maxLabels: { type: Number, required: false },
    getMoreLabel: { type: Function as PropType<(count: number) => string>, required: false },
  },
  slots: Object as SlotsType<{ default?: (state: ComboboxValueState) => VNodeChild }>,
  setup(props, { slots }) {
    return () => {
      const scope = useScope();
      const values = scope?.compound.values() ?? [];
      const labels = scope?.compound.labels() ?? [];
      const label = comboboxValueText(labels, props.maxLabels, props.getMoreLabel);
      const state: ComboboxValueState = {
        value: scope?.compound.multiple() ? values : values[0],
        values,
        label,
        labels,
        placeholder: values.length === 0,
      };
      return h("span", { "data-part": "value" }, [slots.default?.(state) ?? (values.length > 0 ? label : props.placeholder)]);
    };
  },
});

/** The chips' container. */
export const ComboboxChips = defineComponent({
  name: "ComboboxChips",
  setup(_props, { slots }) {
    return () => h("div", { "data-part": "chips" }, slots.default?.());
  },
});

/** One selected value as a chip; a `ComboboxChipRemove` inside removes it. */
export const ComboboxChip = defineComponent({
  name: "ComboboxChip",
  props: { value: { type: String, required: false } },
  setup(props, { slots }) {
    provide(CHIP, { value: () => props.value });
    return () => h("span", { "data-part": "chip" }, slots.default?.());
  },
});

/** Removes the surrounding chip's value. */
export const ComboboxChipRemove = defineComponent({
  name: "ComboboxChipRemove",
  setup(_props, { slots }) {
    const scope = inject(SCOPE, undefined);
    const chip = inject(CHIP, undefined);
    return () =>
      h(
        "button",
        {
          type: "button",
          tabindex: -1,
          "data-part": "chip-remove",
          onClick: () => {
            const value = chip?.value();
            if (value !== undefined) scope?.compound.dispatch({ type: "remove", value });
          },
        },
        [slots.default?.() ?? "×"],
      );
  },
});

/** A count of chips the host chose not to draw. The slot receives `{ count, labels }`. */
export const ComboboxChipsOverflow = defineComponent({
  name: "ComboboxChipsOverflow",
  props: { count: { type: Number, required: false } },
  slots: Object as SlotsType<{ default?: (state: { readonly count: number; readonly labels: readonly string[] }) => VNodeChild }>,
  setup(props, { slots }) {
    return () => {
      const scope = useScope();
      const labels = scope?.compound.labels() ?? [];
      return h("span", { "data-part": "chips-overflow" }, [slots.default?.({ count: props.count ?? labels.length, labels })]);
    };
  },
});

/** A row's state as its slot receives it. */
export type ComboboxItemSlotState = ComboboxItemState;

/**
 * One choosable row. It registers its value and label with the root, hides
 * while the query filters it out, and selects on press. The slot receives
 * `{ selected, highlighted, disabled, maxReached }`.
 */
export const ComboboxItem = defineComponent({
  name: "ComboboxItem",
  props: {
    value: { type: String, required: true },
    label: { type: String, required: false },
    keywords: { type: Array as PropType<readonly string[]>, required: false },
    disabled: { type: Boolean, default: false },
  },
  emits: { select: (_value: string) => true },
  slots: Object as SlotsType<{ default?: (state: ComboboxItemState) => VNodeChild }>,
  setup(props, { slots, emit }) {
    const scope = inject(SCOPE, undefined);
    const element = shallowRef<HTMLElement | null>(null);
    const text = ref(props.label ?? props.value);
    const label = (): string => props.label ?? text.value;
    const entry = () => ({
      value: props.value,
      label: label(),
      ...(props.keywords === undefined ? {} : { keywords: props.keywords }),
      ...(props.disabled ? { disabled: true } : {}),
    });
    let registration: ReturnType<ComboboxCompound["register"]> | undefined;
    onMounted(() => {
      if (props.label === undefined) text.value = element.value?.textContent?.trim() || props.value;
      registration = scope?.compound.register(entry(), () => element.value);
    });
    watch(
      () => [props.value, props.label, props.keywords, props.disabled, text.value],
      () => registration?.update(entry()),
    );
    onBeforeUnmount(() => registration?.dispose());
    const selected = computed(() => {
      void scope?.version.value;
      return scope?.compound.values().includes(props.value) ?? false;
    });
    provide(ITEM, { value: props.value, label, selected: () => selected.value });
    return () => {
      void scope?.version.value;
      if (scope !== undefined && scope.compound.query() !== "" && !scope.compound.matches(entry())) return null;
      const state = scope?.compound.itemState(props.value, props.disabled) ?? {
        selected: false,
        highlighted: false,
        disabled: props.disabled,
        maxReached: false,
      };
      return h(
        "div",
        {
          ref: element,
          role: "option",
          id: registration?.id,
          "data-part": "option",
          "data-value": props.value,
          "aria-selected": state.selected ? "true" : "false",
          ...(state.selected ? { "data-selected": "" } : {}),
          ...(state.highlighted ? { "data-highlighted": "" } : {}),
          ...(state.disabled ? { "aria-disabled": "true", "data-disabled": "" } : {}),
          onPointermove: () => {
            if (scope === undefined || state.disabled) return;
            const index = scope.compound.visible().findIndex((row) => row.value === props.value);
            scope.compound.dispatch({ type: "highlight", value: props.value, index });
          },
          onMousedown: (event: MouseEvent) => event.preventDefault(),
          onClick: () => {
            if (state.disabled) return;
            scope?.compound.dispatch({ type: "toggle", value: props.value });
            emit("select", props.value);
          },
        },
        [slots.default?.(state)],
      );
    };
  },
});

/** The row's label; the slot receives the label split around the typed query. */
export const ComboboxItemText = defineComponent({
  name: "ComboboxItemText",
  slots: Object as SlotsType<{ default?: (state: { readonly segments: readonly ComboboxMatchSegment[] }) => VNodeChild }>,
  setup(_props, { slots }) {
    const item = inject(ITEM, undefined);
    return () => {
      const scope = useScope();
      const label = item?.label() ?? "";
      const content = slots.default?.({ segments: comboboxMatchSegments(label, scope?.compound.query() ?? "") });
      return h("span", { "data-part": "label" }, content ?? label);
    };
  },
});

/** The selected row's mark; renders only while its row is selected unless `keepMounted`. */
export const ComboboxItemIndicator = defineComponent({
  name: "ComboboxItemIndicator",
  props: { keepMounted: { type: Boolean, default: false } },
  setup(props, { slots }) {
    const item = inject(ITEM, undefined);
    return () => {
      useScope();
      const selected = item?.selected() ?? false;
      if (!selected && !props.keepMounted) return null;
      return h(
        "span",
        { "data-part": "indicator", "aria-hidden": "true", ...(selected ? { "data-selected": "" } : { hidden: true }) },
        slots.default?.(),
      );
    };
  },
});

/** A decorative icon inside a row; `mirror` flips it in right-to-left text. */
export const ComboboxItemIcon = defineComponent({
  name: "ComboboxItemIcon",
  props: { mirror: { type: Boolean, default: false } },
  setup(props, { slots }) {
    return () =>
      h("span", { "data-part": "icon", "aria-hidden": "true", ...(props.mirror ? { "data-mirror": "" } : {}) }, slots.default?.());
  },
});

/** A decorative icon for the selected value beside the field. */
export const ComboboxValueIcon = defineComponent({
  name: "ComboboxValueIcon",
  setup(_props, { slots }) {
    return () => h("span", { "data-part": "value-icon", "aria-hidden": "true" }, slots.default?.());
  },
});

/** A labelled run of rows; a `ComboboxGroupLabel` inside names it. */
export const ComboboxGroup = defineComponent({
  name: "ComboboxGroup",
  setup(_props, { slots }) {
    const labelId = `bevelo-combobox-group-${useId().replace(/[^a-zA-Z0-9_-]/gu, "")}`;
    provide(GROUP, labelId);
    return () => h("div", { role: "group", "data-part": "group", "aria-labelledby": labelId }, slots.default?.());
  },
});

/** The heading of the surrounding group. */
export const ComboboxGroupLabel = defineComponent({
  name: "ComboboxGroupLabel",
  setup(_props, { slots }) {
    const id = inject(GROUP, undefined);
    return () => h("div", { id, "data-part": "label", "data-scope": "group" }, slots.default?.());
  },
});

/** A rule between groups. */
export const ComboboxSeparator = defineComponent({
  name: "ComboboxSeparator",
  setup() {
    return () => h("div", { role: "separator", "data-part": "separator" });
  },
});

/**
 * Selects every enabled row, or clears them once all are chosen. The slot
 * receives `{ checked, indeterminate }`.
 */
export const ComboboxSelectAll = defineComponent({
  name: "ComboboxSelectAll",
  slots: Object as SlotsType<{ default?: (state: { readonly checked: boolean; readonly indeterminate: boolean }) => VNodeChild }>,
  setup(_props, { slots }) {
    return () => {
      const scope = useScope();
      const state = scope?.compound.selectAllState() ?? { checked: false, indeterminate: false };
      return h(
        "div",
        {
          role: "option",
          "data-part": "select-all",
          "aria-selected": state.checked ? "true" : "false",
          ...(state.indeterminate ? { "data-indeterminate": "" } : {}),
          onMousedown: (event: MouseEvent) => event.preventDefault(),
          onClick: () => scope?.compound.selectAll(),
        },
        [slots.default?.(state) ?? "Select all"],
      );
    };
  },
});
