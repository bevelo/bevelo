// The Vue adapter for `Listbox`: the primitive owns the
// selection machine and the sections; Vue owns the rows and the focus gesture
// a press on a row implies (focus stays on the list).
//
// `v-model` is the value (an array when `multiple`). The `option` slot renders
// a row's content; `checkIcon` replaces the selected row's glyph; `groupLabel`
// draws a visible heading inside each group (the group is already named by
// its `aria-label`, so the heading is hidden from assistive technology).
// `readOnly` pins the selection, `@highlight` reports the keyboard's row, and a
// template ref reaches `api` with `focus`, `selectAll` and `clear` added.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, onBeforeUnmount, shallowRef } from "vue";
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
    /** Shows the selection but refuses every change. */
    readOnly: { type: Boolean, default: false },
    /** The axis the rows are laid out on, written as `data-orientation`. */
    orientation: { type: String as PropType<"horizontal" | "vertical">, required: false },
  },
  emits: { ...schema.emits, highlight: (_value: string | undefined, _details: { readonly index: number }) => true },
  slots: Object as SlotsType<{
    option?: (props: OptionSlotProps) => VNodeChild;
    checkIcon?: (props: OptionSlotProps) => VNodeChild;
    groupLabel?: (props: { readonly group: string; readonly index: number }) => VNodeChild;
  }>,
  setup(props, { attrs, slots, emit, expose }) {
    const handle = usePrimitive(
      listboxPrimitive,
      schema.bind(props, () => {
        if (!props.readOnly) return { options: props.options ?? EMPTY_OPTIONS };
        const pinned = props.modelValue ?? props.value ?? props.defaultValue ?? (props.multiple ? [] : "");
        return { options: props.options ?? EMPTY_OPTIONS, value: pinned, onChange: undefined };
      }),
    );
    const api = handle.api;
    const root = shallowRef<HTMLElement | null>(null);

    // The keyboard's row changes on the live channel, which does not bump the
    // revision, so the report listens to both channels.
    let highlighted = api.activeValue();
    const reportHighlight = (): void => {
      const next = api.activeValue();
      if (next === highlighted) return;
      highlighted = next;
      emit("highlight", next, { index: api.activeIndex() ?? -1 });
    };
    const stops = [handle.instance.subscribe(reportHighlight), handle.instance.subscribeLive(reportHighlight)];
    onBeforeUnmount(() => {
      for (const stop of stops) stop();
    });

    const selectable = (): string[] =>
      api
        .entries()
        .filter((entry) => entry.option.disabled !== true)
        .map((entry) => entry.option.value);
    expose({
      api: {
        ...api,
        focus: () => root.value?.focus(),
        selectAll: () => {
          const all = selectable();
          api.writeSelection(all, props.multiple ? all : (all[0] ?? ""));
        },
        clear: () => api.writeSelection([], props.multiple ? [] : ""),
      },
    });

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
        const heading =
          slots.groupLabel === undefined
            ? []
            : [
                h("div", { key: "label", "data-part": "label", "data-scope": "group", "aria-hidden": "true" }, [
                  slots.groupLabel({ group: section.group, index }),
                ]),
              ];
        rows.push(
          renderPart(handle, "group", { key: `section:${index}` }, [...heading, ...section.options.map(row)], { index }),
        );
      });
      return renderPart(
        handle,
        "root",
        {
          ...attrs,
          ref: root,
          ...(props.orientation === undefined ? {} : { "data-orientation": props.orientation }),
          ...(props.readOnly ? { "aria-readonly": "true", "data-readonly": "" } : {}),
        },
        rows,
      );
    };
  },
});

/** Props for `Listbox`. */
export type ListboxProps = InstanceType<typeof Listbox>["$props"];
