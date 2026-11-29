// The Vue adapter for `Listbox` on the headless path: the primitive owns the
// selection machine and the sections; Vue owns the rows and the focus gesture
// a press on a row implies (focus stays on the list).
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { listboxPrimitive } from "@ui-kit/core";
import type { OptionSection } from "@ui-kit/core";

type OptionEntry = OptionSection["options"][number];
import { usePrimitive, renderPart } from "./headless";
import type { HeadlessHandle } from "./headless";
import { descriptionNodes } from "./describe";

const EMPTY_OPTIONS: readonly never[] = [];
type Handle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** One option row: icon, label, and the check indicator when selected. */
function listboxRow(
  handle: Handle,
  entry: OptionEntry,
): ReturnType<typeof renderPart> {
  const option = entry.option;
  const icon = renderPart(
    handle as never,
    "icon",
    option.icon === undefined ? {} : {},
    option.icon === undefined ? undefined : (descriptionNodes([option.icon]) as never),
    { index: entry.index },
  );
  const indicator = renderPart(handle as never, "indicator", {}, "✓", { index: entry.index });
  return renderPart(
    handle as never,
    "option",
    { key: option.value },
    [h(Fragment, null, [icon, option.label, indicator] as never)],
    { index: entry.index },
  );
}

export const Listbox = defineComponent({
  name: "Listbox",
  inheritAttrs: false,
  props: {
    value: { type: [String, Array], required: false },
    defaultValue: { type: [String, Array], required: false },
    multiple: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    options: { type: Array, required: false },
    indicator: { type: Boolean, default: false },
    id: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(listboxPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      multiple: props.multiple,
      disabled: props.disabled,
      label: props.label,
      options: props.options ?? EMPTY_OPTIONS,
      indicator: props.indicator,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
      id: props.id,
    }));
    const api = handle.api as { sections(): readonly OptionSection[] };

    return () => {
      void handle.revision.value;
      const sections = api.sections();
      const rows: unknown[] = [];
      for (let index = 0; index < sections.length; index += 1) {
        const section = sections[index];
        if (section === undefined) continue;
        if (section.group === undefined) {
          for (const entry of section.options) {
            rows.push(listboxRow(handle as unknown as Handle, entry));
          }
          continue;
        }
        rows.push(
          renderPart(
            handle as never,
            "group",
            { key: `section:${index}` },
            section.options.map((entry) =>
              listboxRow(handle as unknown as Handle, entry),
            ) as never,
            { index },
          ),
        );
      }

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange" || key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, rows as never);
    };
  },
});

/** Props for `Listbox`. */
export type ListboxProps = InstanceType<typeof Listbox>["$props"];
