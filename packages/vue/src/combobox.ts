// The Vue adapter for `Combobox` on the headless path: the primitive owns the
// value machine, filtering and the sections; the anchored-panel binding owns
// positioning and dismissal; Vue owns the input, the rows and the focus
// orchestration. Structurally the select's sibling: the input is the anchor.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, computed } from "vue";
import { comboboxPrimitive, resolvePlacement } from "@bevelo/core";
import type { ListboxOption, OptionSection, IndexedOption } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes } from "./describe";

const EMPTY_OPTIONS: readonly ListboxOption[] = [];
const PANEL_STYLE = { position: "fixed", left: "0", top: "0" } as const;
const noop = (): void => {};

export const Combobox = defineComponent({
  name: "Combobox",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    inputValue: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    showLabel: { type: Boolean, default: false },
    trigger: { type: Boolean, default: false },
    clearable: { type: Boolean, default: false },
    create: { type: Boolean, default: false },
    indicator: { type: Boolean, default: false },
    status: { type: String, required: false },
    valueIcon: { type: Boolean, default: false },
    name: { type: String, required: false },
    form: { type: String, required: false },
    required: { type: Boolean, default: false },
    options: { type: Array, required: false },
    filter: { type: Function, required: false },
    placement: { type: String, required: false },
    side: { type: String, required: false },
    align: { type: String, required: false },
    offset: { type: Number, required: false },
    sideOffset: { type: Number, required: false },
    alignOffset: { type: Number, required: false },
    collisionPadding: { type: [Number, Object], required: false },
    collisionBoundary: { type: [Object, Array], required: false },
    arrow: { type: Function, required: false },
    arrowPadding: { type: Number, required: false },
    container: { type: [Object, Function], required: false },
    id: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const resolved = computed(() =>
      resolvePlacement({
        placement: props.placement as never,
        side: props.side as never,
        align: props.align as never,
        offset: props.offset,
        sideOffset: props.sideOffset,
        alignOffset: props.alignOffset,
        collisionPadding: props.collisionPadding as never,
        collisionBoundary: props.collisionBoundary as never,
        defaultPlacement: "bottom",
        defaultOffset: 8,
      }),
    );

    const handle = usePrimitive(comboboxPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      open: props.open,
      defaultOpen: props.defaultOpen,
      inputValue: props.inputValue,
      disabled: props.disabled,
      label: props.label,
      showLabel: props.showLabel,
      trigger: props.trigger,
      clearable: props.clearable,
      create: props.create,
      onCreate: attrs["onCreate"],
      indicator: props.indicator,
      status: props.status,
      valueIcon: props.valueIcon,
      name: props.name,
      form: props.form,
      required: props.required,
      options: (props.options as readonly ListboxOption[] | undefined) ?? EMPTY_OPTIONS,
      filter: props.filter,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
      onInput: attrs["onInput"],
      onInputChange: attrs["onInputChange"],
      onOpenChange: attrs["onOpenChange"],
      placement: resolved.value.placement,
      offset: resolved.value.offset ?? 8,
      alignOffset: props.alignOffset,
      padding: resolved.value.padding,
      boundary: resolved.value.boundary,
      arrow: props.arrow,
      arrowPadding: props.arrowPadding,
      id: props.id,
    }));
    const api = handle.api as {
      sections(): readonly OptionSection[];
      createText(): string;
    };

    const containerElement =
      typeof props.container === "function" ? (props.container as () => HTMLElement)() : (props.container as HTMLElement | undefined);
    if (containerElement !== undefined) {
      providePortalTarget(containerElement);
    }

    return () => {
      void handle.revision.value;
      const state = handle.state as unknown as { value?: string };
      const options = (props.options as readonly ListboxOption[] | undefined) ?? EMPTY_OPTIONS;
      const selectedOption =
        state.value === undefined ? undefined : options.find((option) => option.value === state.value);

      const valueIconPart = renderPart(
        handle as never,
        "icon",
        { key: "value-icon" },
        selectedOption?.icon === undefined ? undefined : (descriptionNodes([selectedOption.icon]) as never),
        { scope: "value" },
      );
      const labelPart = renderPart(handle as never, "label", { key: "label" }, props.label);
      const input = renderPart(handle as never, "input", {
        key: "input",
        onChange: noop,
      });
      const triggerPart = renderPart(handle as never, "trigger", {
        key: "trigger",
      }, [h("span", { "aria-hidden": "true" }, "▾")]);
      const clearPart = renderPart(handle as never, "clear", { key: "clear" }, "×");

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

      const createRow = renderPart(handle as never, "create", { key: "create" }, `Create “${api.createText()}”`);
      const empty = renderPart(handle as never, "empty", { key: "empty" }, "No results");
      const statusRegion = renderPart(handle as never, "status", { key: "status" }, props.status);
      const list = renderPart(handle as never, "list", { key: "list" }, [
        h(Fragment, null, [...(rows as never[]), createRow] as never),
      ]);
      const content = renderPart(handle as never, "content", {
        key: "content",
        style: { ...PANEL_STYLE },
      }, [h(Fragment, null, [list, empty, statusRegion] as never)], { portal: true });

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (["onChange", "onValueChange", "onInput", "onInputChange", "onOpenChange", "onCreate"].includes(key)) continue;
        host[key] = value;
      }
      const carrier = renderPart(handle as never, "carrier", { key: "carrier" });
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [valueIconPart, labelPart, input, triggerPart, clearPart, content, carrier] as never),
      ]);
    };
  },
});

/** Props for `Combobox`. */
export type ComboboxProps = InstanceType<typeof Combobox>["$props"];
