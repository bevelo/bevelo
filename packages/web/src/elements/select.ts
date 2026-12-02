// <bevelo-select> — strict custom element: the trigger group in the host, the
// panel portalled into the layer root via Core's `portal: true`, carriers for
// the form. Positioning, dismissal, disabled close arbitration, and focus follow
// run from Core `slot.bind`.
//
// @experimental — the distribution's shape may change in any minor release.

import { selectPrimitive } from "@bevelo/core/primitives/select";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

interface SelectOption {
  value: string;
  label: string;
  icon?: Child;
}

interface IndexedEntry {
  index: number;
  option: SelectOption;
}

interface SelectSection {
  group?: string;
  options: readonly IndexedEntry[];
}

const PANEL_STYLE = "position: absolute; margin: 0;";

export const UiSelectElement = defineStrictElement(selectPrimitive, {
  tag: "bevelo-select",
  form: formField("value"),
  bindings: {
    value: "text",
    defaultValue: "text",
    multiple: "boolean",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    label: "text",
    placeholder: "text",
    clearable: "boolean",
    searchable: "boolean",
    selectAll: "boolean",
    status: "text",
    indicator: "boolean",
    valueIcon: "boolean",
    placement: "text",
    open: "boolean",
    defaultOpen: "boolean",
    id: "text",
  },
  events: {
    onChange: "bevelo-change",
    onOpenChange: "bevelo-open-change",
    onClear: "bevelo-clear",
  },
  compose: ({ part, instance, options }) => {
    // The instance state carries `value` (singular, string or list); `values`
    // only exists in the root part's computed state. Reading `state.values`
    // here was how the carriers and the value icon stayed empty forever.
    const state = instance.get() as { value?: string | readonly string[] };
    const list = (options.options ?? []) as readonly SelectOption[];
    const rawValue = state.value;
    const selected: readonly string[] = typeof rawValue === "string" ? [rawValue] : rawValue ?? [];
    const selectedOption = selected.length === 1
      ? list.find((option) => option.value === selected[0])
      : undefined;

    const valueState = instance.part("value")?.state as { text?: string } | undefined;
    const valueText = part("value", [valueState?.text ?? ""]);
    const valueIcon = part(
      "icon",
      selectedOption?.icon === undefined ? [] : [selectedOption.icon],
      {},
      { scope: "value" },
    );
    const clearButton = part("clear", ["×"]);
    const triggerButton = part("button", [valueIcon, valueText]);
    const trigger = {
      tag: "div",
      key: "trigger-group",
      attrs: { "data-slot": "select-trigger-group" },
      children: [triggerButton, clearButton] as unknown as Child[],
    } as unknown as Child;

    const search = part("input");
    const selectAllRow = part("all", ["Select all"]);

    const api = instance.api as { sections(): readonly SelectSection[] };
    const optionRow = (entry: IndexedEntry): Child => {
      const icon = part(
        "icon",
        entry.option.icon === undefined ? [] : [entry.option.icon],
        {},
        { index: entry.index, scope: "item" },
      );
      const labelNode = part("label", [entry.option.label], {}, { index: entry.index, scope: "item" });
      const indicatorNode = part("indicator", ["✓"], {}, { index: entry.index, scope: "item" });
      return part("option", [icon, labelNode, indicatorNode], { key: entry.option.value }, { index: entry.index });
    };

    const rows: Child[] = [];
    api.sections().forEach((section, index) => {
      if (section.group === undefined) {
        for (const entry of section.options) {
          rows.push(optionRow(entry));
        }
        return;
      }
      const groupLabel = part("label", [section.group], {}, { index, scope: "group" });
      rows.push(
        part("group", [groupLabel, ...section.options.map(optionRow)], {}, { index }),
      );
    });

    const listbox = part("listbox", [selectAllRow, ...rows]);
    const statusRegion = part("status", typeof options.status === "string" ? [options.status] : []);
    const content = part("content", [search, listbox, statusRegion], { style: PANEL_STYLE });

    const carriers = selected.map((value, index) =>
      part("carrier", [], { key: `carrier:${value}:${index}` }, { index }),
    );

    return [part("root", [trigger, ...carriers]), content];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-select": InstanceType<typeof UiSelectElement>;
  }
}
