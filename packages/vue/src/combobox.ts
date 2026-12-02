// The Vue adapter for `Combobox` on the headless path: the primitive owns the
// value machine, filtering and the sections; the anchored-panel binding owns
// positioning and dismissal; Vue owns the input, the rows and the focus
// orchestration. Structurally the select's sibling: the input is the anchor.
//
// `v-model` is the value, `v-model:open` the panel, `v-model:inputValue` the
// typed text. The `option` slot renders a row's content; `empty`, `create`,
// `triggerIcon`, `clearIcon` and `checkIcon` replace the built-in texts and
// glyphs, which `emptyText` and `createText` also set.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import type { PropType, SlotsType, VNodeChild } from "vue";
import { comboboxPrimitive } from "@bevelo/core";
import type { ListboxOption, IndexedOption } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes } from "./describe";
import { vueOptions } from "./options";
import { placementProps, usePlacement } from "./placement";
import { optionSlotProps } from "./option-row";
import type { OptionSlotProps } from "./option-row";

const schema = vueOptions(comboboxPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
  open: ["open", "onOpenChange"],
  inputValue: ["inputValue", "onInput"],
});

const EMPTY_OPTIONS: readonly ListboxOption[] = [];
const PANEL_STYLE = { position: "fixed", left: "0", top: "0" } as const;
const noop = (): void => {};

export const Combobox = defineComponent({
  name: "Combobox",
  inheritAttrs: false,
  props: {
    ...schema.props,
    ...placementProps,
    options: { type: Array as PropType<readonly ListboxOption[]>, required: false },
    label: { type: String, default: "" },
    container: { type: [Object, Function] as PropType<HTMLElement | (() => HTMLElement)>, required: false },
    /** Shown when no option matches the typed text. */
    emptyText: { type: String, default: "No results" },
    /** The create row's text for the typed value. */
    createText: { type: Function as PropType<(text: string) => string>, default: (text: string) => `Create “${text}”` },
  },
  emits: schema.emits,
  slots: Object as SlotsType<{
    option?: (props: OptionSlotProps) => VNodeChild;
    empty?: () => VNodeChild;
    create?: (props: { readonly text: string }) => VNodeChild;
    triggerIcon?: () => VNodeChild;
    clearIcon?: () => VNodeChild;
    checkIcon?: (props: OptionSlotProps) => VNodeChild;
  }>,
  setup(props, { attrs, slots }) {
    const resolved = usePlacement(props, "bottom", 8);
    const handle = usePrimitive(
      comboboxPrimitive,
      schema.bind(props, () => ({
        options: props.options ?? EMPTY_OPTIONS,
        placement: resolved.value.placement,
        offset: resolved.value.offset ?? 8,
        padding: resolved.value.padding,
        boundary: resolved.value.boundary,
      })),
    );
    const api = handle.api;

    const container = typeof props.container === "function" ? props.container() : props.container;
    if (container !== undefined) {
      providePortalTarget(container);
    }

    return () => {
      void handle.revision.value;
      const value = (handle.state as { value?: string }).value;
      const options = props.options ?? EMPTY_OPTIONS;
      const selectedOption = value === undefined ? undefined : options.find((option) => option.value === value);

      const valueIconPart = renderPart(
        handle,
        "icon",
        { key: "value-icon" },
        selectedOption?.icon === undefined ? undefined : descriptionNodes([selectedOption.icon]),
        { scope: "value" },
      );
      const labelPart = renderPart(handle, "label", { key: "label" }, props.label);
      const input = renderPart(handle, "input", { key: "input", onChange: noop });
      const triggerPart = renderPart(handle, "trigger", { key: "trigger" }, [
        h("span", { "aria-hidden": "true" }, slots.triggerIcon?.() ?? "▾"),
      ]);
      const clearPart = renderPart(handle, "clear", { key: "clear" }, slots.clearIcon?.() ?? "×");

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

      const typed = api.createText();
      const createRow = renderPart(
        handle,
        "create",
        { key: "create" },
        slots.create?.({ text: typed }) ?? props.createText(typed),
      );
      const empty = renderPart(handle, "empty", { key: "empty" }, slots.empty?.() ?? props.emptyText);
      const statusRegion = renderPart(handle, "status", { key: "status" }, props.status);
      const list = renderPart(handle, "list", { key: "list" }, [h(Fragment, null, [...rows, createRow])]);
      const content = renderPart(
        handle,
        "content",
        { key: "content", style: { ...PANEL_STYLE } },
        [h(Fragment, null, [list, empty, statusRegion])],
        { portal: true },
      );
      const carrier = renderPart(handle, "carrier", { key: "carrier" });
      return renderPart(handle, "root", { ...attrs }, [
        h(Fragment, null, [valueIconPart, labelPart, input, triggerPart, clearPart, content, carrier]),
      ]);
    };
  },
});

/** Props for `Combobox`. */
export type ComboboxProps = InstanceType<typeof Combobox>["$props"];
