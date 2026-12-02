// The Vue adapter for `Select`: the primitive owns the
// value machine, typeahead and the sections; the anchored-panel binding owns
// positioning and dismissal; Vue owns the trigger, the rows and the focus
// orchestration (focusToken bumps land in search or back on the trigger).
//
// `v-model` is the value (an array when `multiple`), `v-model:open` the panel.
// The `option` slot renders a row's content, `value` the trigger's text and
// `empty` the panel's content when no row is left; `clearIcon` and `checkIcon`
// replace the glyphs and `selectAllText` the select-all row's text. The
// `highlight` and `queryChange` events report the active row and the search
// text; the component exposes `api` (the primitive's api plus `focus`,
// `setValue` and `getValue`) through a template ref.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, onBeforeUnmount } from "vue";
import type { PropType, SlotsType, VNodeChild } from "vue";
import { selectPrimitive } from "@bevelo/core";
import type { ListboxOption, IndexedOption, PrimitiveSelectApi } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes } from "./describe";
import { vueOptions } from "./options";
import { placementProps, usePlacement } from "./placement";
import { optionSlotProps } from "./option-row";
import type { OptionSlotProps } from "./option-row";

const schema = vueOptions(selectPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
  open: ["open", "onOpenChange"],
});

/** What the `value` slot receives: the selection as the trigger shows it. */
export interface SelectValueSlotProps {
  /** The trigger's text for the selection; "" with no selection. */
  readonly label: string;
  /** Each selected option's label. */
  readonly labels: readonly string[];
  readonly value: string | readonly string[] | null;
  readonly values: readonly string[];
  /** True while nothing is selected. */
  readonly placeholder: boolean;
}

/** What the `empty` slot receives. */
export interface SelectEmptySlotProps {
  /** The `status` prop, "idle" when unset. */
  readonly status: string;
  /** The search field's text. */
  readonly query: string;
  /** Rows the listbox shows. */
  readonly count: number;
  readonly empty: boolean;
  /** `status === "loading"`. */
  readonly loading: boolean;
}

/** The exposed `api`: the primitive's api plus the trigger's focus and value access. */
export interface SelectApi extends PrimitiveSelectApi {
  /** Focuses the trigger. */
  focus(): void;
  /** `null` clears; an array clears, then selects each; a string selects it. */
  setValue(value: string | readonly string[] | null): void;
  getValue(): string | string[] | undefined;
}

interface SelectRootState {
  readonly value?: string | string[] | null;
  readonly values?: readonly string[];
  readonly text?: string;
  readonly activeValue?: string | undefined;
  readonly activeIndex?: number | undefined;
  readonly query?: string;
}

const EMPTY_OPTIONS: readonly ListboxOption[] = [];
const PANEL_STYLE = { position: "fixed", left: "0", top: "0" } as const;
const noop = (): void => {};

export const Select = defineComponent({
  name: "Select",
  inheritAttrs: false,
  props: {
    ...schema.props,
    ...placementProps,
    options: { type: Array as PropType<readonly ListboxOption[]>, required: false },
    label: { type: String, default: "" },
    container: { type: [Object, Function] as PropType<HTMLElement | (() => HTMLElement)>, required: false },
    /** The select-all row's text. */
    selectAllText: { type: String, default: "Select all" },
  },
  emits: {
    ...schema.emits,
    highlight: (_value: string | undefined, _details: { readonly index: number }) => true,
    queryChange: (_query: string) => true,
  },
  slots: Object as SlotsType<{
    option?: (props: OptionSlotProps) => VNodeChild;
    value?: (props: SelectValueSlotProps) => VNodeChild;
    empty?: (props: SelectEmptySlotProps) => VNodeChild;
    clearIcon?: () => VNodeChild;
    checkIcon?: (props: OptionSlotProps) => VNodeChild;
  }>,
  setup(props, { attrs, slots, emit, expose }) {
    const resolved = usePlacement(props, "bottom", 8);
    const handle = usePrimitive(
      selectPrimitive,
      schema.bind(props, () => ({
        options: props.options ?? EMPTY_OPTIONS,
        placement: resolved.value.placement,
        offset: resolved.value.offset ?? 8,
        padding: resolved.value.padding,
        boundary: resolved.value.boundary,
      })),
    );
    const api = handle.api;
    const rootState = (): SelectRootState => handle.state as SelectRootState;

    let seen = { active: rootState().activeValue, query: rootState().query ?? "" };
    const unsubscribe = handle.instance.subscribeLive(() => {
      const state = rootState();
      const previous = seen;
      seen = { active: state.activeValue, query: state.query ?? "" };
      if (previous.active !== seen.active) {
        emit("highlight", seen.active, { index: state.activeIndex ?? -1 });
      }
      if (previous.query !== seen.query) {
        emit("queryChange", seen.query);
      }
    });
    onBeforeUnmount(unsubscribe);

    let trigger: HTMLElement | null = null;
    const setTrigger = (node: unknown): void => {
      trigger = node instanceof HTMLElement ? node : null;
    };
    const controller: SelectApi = {
      ...api,
      focus: () => trigger?.focus(),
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
    expose({ api: controller });

    const container = typeof props.container === "function" ? props.container() : props.container;
    if (container !== undefined) {
      providePortalTarget(container);
    }

    return () => {
      void handle.revision.value;
      const state = rootState();
      const options = props.options ?? EMPTY_OPTIONS;
      const selected = state.values ?? [];
      const selectedOption =
        selected.length === 1 ? options.find((option) => option.value === selected[0]) : undefined;

      const valueText = renderPart(
        handle,
        "value",
        { key: "value" },
        slots.value === undefined ? state.text : slots.value(valueSlotProps(state, options)),
      );
      const valueIconPart = renderPart(
        handle,
        "icon",
        { key: "value-icon" },
        selectedOption?.icon === undefined ? undefined : descriptionNodes([selectedOption.icon]),
        { scope: "value" },
      );
      const clearButton = renderPart(handle, "clear", { key: "clear" }, slots.clearIcon?.() ?? "×");
      const triggerButton = renderPart(handle, "button", { key: "button", ref: setTrigger }, [
        h(Fragment, null, [valueIconPart, valueText]),
      ]);
      const trigger = h("div", { "data-slot": "select-trigger-group" }, [triggerButton, clearButton]);

      const search = renderPart(handle, "input", { key: "input", onChange: noop });
      const selectAllRow = renderPart(handle, "all", { key: "all" }, props.selectAllText);

      const optionRow = (entry: IndexedOption): VNodeChild => {
        const option = entry.option;
        const address = { index: entry.index, scope: "item" };
        const scope = optionSlotProps(
          option,
          entry.index,
          handle.part("option", { index: entry.index })?.state as Parameters<typeof optionSlotProps>[2],
        );
        const content =
          slots.option !== undefined
            ? [slots.option(scope)]
            : [
                renderPart(
                  handle,
                  "icon",
                  { key: `${option.value}-icon` },
                  option.icon === undefined ? undefined : descriptionNodes([option.icon]),
                  address,
                ),
                renderPart(handle, "label", { key: `${option.value}-label` }, option.label, address),
                renderPart(
                  handle,
                  "indicator",
                  { key: `${option.value}-ind` },
                  slots.checkIcon?.(scope) ?? "✓",
                  address,
                ),
              ];
        return renderPart(handle, "option", { key: option.value }, [h(Fragment, null, content)], {
          index: entry.index,
        });
      };

      const rows: VNodeChild[] = [];
      api.sections().forEach((section, index) => {
        if (section.group === undefined) {
          for (const entry of section.options) {
            rows.push(optionRow(entry));
          }
          return;
        }
        const groupLabel = renderPart(handle, "label", { key: `gl${index}` }, section.group, {
          index,
          scope: "group",
        });
        rows.push(
          renderPart(handle, "group", { key: `section:${index}` }, [
            h(Fragment, null, [groupLabel, ...section.options.map(optionRow)]),
          ], { index }),
        );
      });

      const listbox = renderPart(handle, "listbox", { key: "listbox" }, [
        h(Fragment, null, [selectAllRow, ...rows]),
      ]);
      const statusRegion = renderPart(handle, "status", { key: "status" }, props.status);
      const count = api.visible().length;
      const status = typeof props.status === "string" ? props.status : "idle";
      const emptyNode =
        slots.empty === undefined || count > 0
          ? null
          : h(
              "div",
              { key: "empty", "data-part": "empty" },
              [slots.empty({ status, query: state.query ?? "", count, empty: true, loading: status === "loading" })],
            );
      const content = renderPart(
        handle,
        "content",
        { key: "content", style: { ...PANEL_STYLE } },
        [h(Fragment, null, [search, emptyNode, listbox, statusRegion])],
        { portal: true },
      );
      const carriers = selected.map((value, index) =>
        renderPart(handle, "carrier", { key: "carrier:" + value + ":" + String(index) }, undefined, { index }),
      );
      return renderPart(handle, "root", { ...attrs }, [h(Fragment, null, [trigger, content, ...carriers])]);
    };
  },
});

function valueSlotProps(state: SelectRootState, options: readonly ListboxOption[]): SelectValueSlotProps {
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

/** Props for `Select`. */
export type SelectProps = InstanceType<typeof Select>["$props"];
