// The Vue adapter for `Select` on the headless path: the primitive owns the
// value machine, typeahead and the sections; the anchored-panel binding owns
// positioning and dismissal; Vue owns the trigger, the rows and the focus
// orchestration (focusToken bumps land in search or back on the trigger).
//
// @stable — follows semver.

import { defineComponent, h, Fragment, computed } from "vue";
import { selectPrimitive, resolvePlacement } from "@bevelo/core";
import type { ListboxOption, OptionSection, IndexedOption } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes } from "./describe";

const EMPTY_OPTIONS: readonly ListboxOption[] = [];
const PANEL_STYLE = { position: "fixed", left: "0", top: "0" } as const;
const noop = (): void => {};

export const Select = defineComponent({
  name: "Select",
  inheritAttrs: false,
  props: {
    value: { type: [String, Array], required: false },
    defaultValue: { type: [String, Array], required: false },
    multiple: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    invalid: { type: Boolean, default: false },
    label: { type: String, default: "" },
    options: { type: Array, required: false },
    placeholder: { type: String, default: "Select" },
    clearable: { type: Boolean, default: false },
    searchable: { type: Boolean, default: false },
    selectAll: { type: Boolean, default: false },
    status: { type: String, required: false },
    indicator: { type: Boolean, default: false },
    valueIcon: { type: Boolean, default: false },
    name: { type: String, required: false },
    form: { type: String, required: false },
    required: { type: Boolean, default: false },
    placement: { type: String, required: false },
    side: { type: String, required: false },
    align: { type: String, required: false },
    sideOffset: { type: Number, required: false },
    alignOffset: { type: Number, required: false },
    collisionPadding: { type: [Number, Object], required: false },
    collisionBoundary: { type: [Object, Array], required: false },
    arrow: { type: Function, required: false },
    arrowPadding: { type: Number, required: false },
    container: { type: [Object, Function], required: false },
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    id: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const resolved = computed(() =>
      resolvePlacement({
        placement: props.placement as never,
        side: props.side as never,
        align: props.align as never,
        sideOffset: props.sideOffset,
        alignOffset: props.alignOffset,
        collisionPadding: props.collisionPadding as never,
        collisionBoundary: props.collisionBoundary as never,
        defaultPlacement: "bottom",
        defaultOffset: 8,
      }),
    );

    const handle = usePrimitive(selectPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      multiple: props.multiple,
      disabled: props.disabled,
      readOnly: props.readOnly,
      invalid: props.invalid,
      label: props.label,
      options: (props.options as readonly ListboxOption[] | undefined) ?? EMPTY_OPTIONS,
      placeholder: props.placeholder,
      clearable: props.clearable,
      searchable: props.searchable,
      selectAll: props.selectAll,
      status: props.status,
      indicator: props.indicator,
      valueIcon: props.valueIcon,
      name: props.name,
      form: props.form,
      required: props.required,
      placement: resolved.value.placement,
      offset: resolved.value.offset ?? 8,
      alignOffset: props.alignOffset,
      padding: resolved.value.padding,
      boundary: resolved.value.boundary,
      arrow: props.arrow,
      arrowPadding: props.arrowPadding,
      open: props.open,
      defaultOpen: props.defaultOpen,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
      onOpenChange: attrs["onOpenChange"],
      onClear: attrs["onClear"],
      id: props.id,
    }));
    const api = handle.api as {
      sections(): readonly OptionSection[];
    };

    const containerElement =
      typeof props.container === "function" ? (props.container as () => HTMLElement)() : (props.container as HTMLElement | undefined);
    if (containerElement !== undefined) {
      providePortalTarget(containerElement);
    }

    return () => {
      void handle.revision.value;
      const state = handle.state as unknown as {
        values: readonly string[];
        text: string;
      };
      const options = (props.options as readonly ListboxOption[] | undefined) ?? EMPTY_OPTIONS;
      const selected = state.values ?? [];
      const selectedOption =
        selected.length === 1 ? options.find((option) => option.value === selected[0]) : undefined;

      const valueText = renderPart(handle as never, "value", { key: "value" }, state.text);
      const valueIconPart = renderPart(
        handle as never,
        "icon",
        { key: "value-icon" },
        selectedOption?.icon === undefined ? undefined : (descriptionNodes([selectedOption.icon]) as never),
        { scope: "value" },
      );
      const clearButton = renderPart(handle as never, "clear", { key: "clear" }, "×");
      const triggerButton = renderPart(handle as never, "button", {
        key: "button",
      }, [h(Fragment, null, [valueIconPart, valueText] as never)]);
      const trigger = h("div", { "data-slot": "select-trigger-group" }, [triggerButton, clearButton]);

      const search = renderPart(handle as never, "input", {
        key: "input",
        onChange: noop,
      });
      const selectAllRow = renderPart(handle as never, "all", { key: "all" }, "Select all");

      const optionRow = (entry: IndexedOption): unknown => {
        const option = entry.option;
        const icon = renderPart(
          handle as never,
          "icon",
          { key: `${entry.option.value}-icon` },
          option.icon === undefined ? undefined : (descriptionNodes([option.icon]) as never),
          { index: entry.index, scope: "item" },
        );
        const labelNode = renderPart(handle as never, "label", { key: `${entry.option.value}-label` }, option.label, {
          index: entry.index,
          scope: "item",
        });
        const indicatorNode = renderPart(handle as never, "indicator", { key: `${entry.option.value}-ind` }, "✓", {
          index: entry.index,
          scope: "item",
        });
        return renderPart(handle as never, "option", { key: entry.option.value }, [
          h(Fragment, null, [icon, labelNode, indicatorNode] as never),
        ], { index: entry.index });
      };

      const rows: unknown[] = [];
      api.sections().forEach((section, index) => {
        if (section.group === undefined) {
          for (const entry of section.options) {
            rows.push(optionRow(entry));
          }
          return;
        }
        const groupLabel = renderPart(handle as never, "label", { key: `gl${index}` }, section.group, {
          index,
          scope: "group",
        });
        rows.push(
          renderPart(handle as never, "group", { key: `section:${index}` }, [
            h(Fragment, null, [groupLabel, ...(section.options.map(optionRow) as never[])] as never),
          ], { index }),
        );
      });

      const listbox = renderPart(handle as never, "listbox", { key: "listbox" }, [
        h(Fragment, null, [selectAllRow, ...(rows as never[])] as never),
      ]);
      const statusRegion = renderPart(handle as never, "status", { key: "status" }, props.status);
      const content = renderPart(handle as never, "content", {
        key: "content",
        style: { ...PANEL_STYLE },
      }, [h(Fragment, null, [search, listbox, statusRegion] as never)], { portal: true });

      const carriers = selected.map((value, index) =>
        renderPart(handle as never, "carrier", { key: "carrier:" + value + ":" + String(index) }, undefined, { index }),
      );

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (["onChange", "onValueChange", "onOpenChange", "onClear"].includes(key)) continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [trigger, content, ...(carriers as never[])] as never),
      ]);
    };
  },
});

/** Props for `Select`. */
export type SelectProps = InstanceType<typeof Select>["$props"];
