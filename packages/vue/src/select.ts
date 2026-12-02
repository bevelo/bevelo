// The Vue adapter for `Select` on the headless path: the primitive owns the
// value machine, typeahead and the sections; the anchored-panel binding owns
// positioning and dismissal; Vue owns the trigger, the rows and the focus
// orchestration (focusToken bumps land in search or back on the trigger).
//
// `v-model` is the value (an array when `multiple`), `v-model:open` the panel.
// The `option` slot renders a row's content; `clearIcon` and `checkIcon`
// replace the glyphs and `selectAllText` the select-all row's text.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import type { PropType, SlotsType, VNodeChild } from "vue";
import { selectPrimitive } from "@bevelo/core";
import type { ListboxOption, IndexedOption } from "@bevelo/core";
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
  emits: schema.emits,
  slots: Object as SlotsType<{
    option?: (props: OptionSlotProps) => VNodeChild;
    clearIcon?: () => VNodeChild;
    checkIcon?: (props: OptionSlotProps) => VNodeChild;
  }>,
  setup(props, { attrs, slots }) {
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

    const container = typeof props.container === "function" ? props.container() : props.container;
    if (container !== undefined) {
      providePortalTarget(container);
    }

    return () => {
      void handle.revision.value;
      const state = handle.state as { values?: readonly string[]; text?: string };
      const options = props.options ?? EMPTY_OPTIONS;
      const selected = state.values ?? [];
      const selectedOption =
        selected.length === 1 ? options.find((option) => option.value === selected[0]) : undefined;

      const valueText = renderPart(handle, "value", { key: "value" }, state.text);
      const valueIconPart = renderPart(
        handle,
        "icon",
        { key: "value-icon" },
        selectedOption?.icon === undefined ? undefined : descriptionNodes([selectedOption.icon]),
        { scope: "value" },
      );
      const clearButton = renderPart(handle, "clear", { key: "clear" }, slots.clearIcon?.() ?? "×");
      const triggerButton = renderPart(handle, "button", { key: "button" }, [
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
      const content = renderPart(
        handle,
        "content",
        { key: "content", style: { ...PANEL_STYLE } },
        [h(Fragment, null, [search, listbox, statusRegion])],
        { portal: true },
      );
      const carriers = selected.map((value, index) =>
        renderPart(handle, "carrier", { key: "carrier:" + value + ":" + String(index) }, undefined, { index }),
      );
      return renderPart(handle, "root", { ...attrs }, [h(Fragment, null, [trigger, content, ...carriers])]);
    };
  },
});

/** Props for `Select`. */
export type SelectProps = InstanceType<typeof Select>["$props"];
