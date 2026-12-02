// The Vue adapter for `Listbox` on the headless path: the primitive owns the
// selection machine and the sections; Vue owns the rows and the focus gesture
// a press on a row implies (focus stays on the list).
//
// `v-model` is the value (an array when `multiple`). The `option` slot renders
// a row's content; `checkIcon` replaces the selected row's glyph.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import type { PropType, SlotsType, VNodeChild } from "vue";
import { listboxPrimitive } from "@bevelo/core";
import type { IndexedOption, ListboxOption } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";
import { vueOptions } from "./options";
import { optionSlotProps } from "./option-row";
import type { OptionSlotProps } from "./option-row";

const schema = vueOptions(listboxPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

const EMPTY_OPTIONS: readonly ListboxOption[] = [];

export const Listbox = defineComponent({
  name: "Listbox",
  inheritAttrs: false,
  props: {
    ...schema.props,
    options: { type: Array as PropType<readonly ListboxOption[]>, required: false },
    label: { type: String, default: "" },
  },
  emits: schema.emits,
  slots: Object as SlotsType<{
    option?: (props: OptionSlotProps) => VNodeChild;
    checkIcon?: (props: OptionSlotProps) => VNodeChild;
  }>,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(
      listboxPrimitive,
      schema.bind(props, () => ({ options: props.options ?? EMPTY_OPTIONS })),
    );
    const api = handle.api;

    const row = (entry: IndexedOption): VNodeChild => {
      const option = entry.option;
      const address = { index: entry.index };
      const scope = optionSlotProps(
        option,
        entry.index,
        handle.part("option", address)?.state as Parameters<typeof optionSlotProps>[2],
      );
      const content =
        slots.option !== undefined
          ? [slots.option(scope)]
          : [
              renderPart(
                handle,
                "icon",
                {},
                option.icon === undefined ? undefined : descriptionNodes([option.icon]),
                address,
              ),
              option.label,
              renderPart(handle, "indicator", {}, slots.checkIcon?.(scope) ?? "✓", address),
            ];
      return renderPart(handle, "option", { key: option.value }, [h(Fragment, null, content)], address);
    };

    return () => {
      void handle.revision.value;
      const rows: VNodeChild[] = [];
      api.sections().forEach((section, index) => {
        if (section.group === undefined) {
          rows.push(...section.options.map(row));
          return;
        }
        rows.push(renderPart(handle, "group", { key: `section:${index}` }, section.options.map(row), { index }));
      });
      return renderPart(handle, "root", { ...attrs }, rows);
    };
  },
});

/** Props for `Listbox`. */
export type ListboxProps = InstanceType<typeof Listbox>["$props"];
