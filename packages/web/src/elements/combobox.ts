// <bevelo-combobox> — strict custom element: the label, input, trigger and clear
// button in the host, the option list portalled to the layer root. The
// primitive owns filtering, the committed value and the typed text; core's
// slot bindings own positioning and dismissal. Form-associated: the committed
// value is submitted under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { comboboxPrimitive } from "@bevelo/core/primitives/combobox";
import type { Child, IndexedOption, ListboxOption, OptionSection } from "@bevelo/core";
import { asChildren, defineStrictElement, portalled } from "../strict/element";
import type { StrictElementContext } from "../strict/element";
import { formField } from "../strict/form-value";

const PANEL_STYLE = "position: fixed; left: 0; top: 0;";

/** One option row: icon, label and the selected tick. */
function optionRow(part: StrictElementContext["part"], entry: IndexedOption): Child {
  const item = { index: entry.index, scope: "item" };
  return part(
    "option",
    [
      part("icon", asChildren(entry.option.icon), {}, item),
      part("label", [entry.option.label], {}, item),
      part("indicator", ["✓"], {}, item),
    ],
    { key: entry.option.value },
    { index: entry.index },
  );
}

/** The option rows of every section, a grouped section under its group label. */
function sectionRows(part: StrictElementContext["part"], sections: readonly OptionSection[]): Child[] {
  const rows: Child[] = [];
  sections.forEach((section, index) => {
    if (section.group === undefined) {
      for (const entry of section.options) rows.push(optionRow(part, entry));
      return;
    }
    const label = part("label", [section.group], {}, { index, scope: "group" });
    rows.push(part("group", [label, ...section.options.map((entry) => optionRow(part, entry))], { key: `section:${index}` }, { index }));
  });
  return rows;
}

export const UiComboboxElement = defineStrictElement(comboboxPrimitive, {
  tag: "bevelo-combobox",
  form: formField("value"),
  bindings: { value: "text", defaultValue: "text" },
  events: {
    onCreate: "bevelo-create",
    onChange: "bevelo-change",
    onInput: "bevelo-input",
    onOpenChange: "bevelo-open-change",
  },
  compose: ({ part, instance, options }) => {
    const api = instance.api as { sections(): readonly OptionSection[]; createText(): string };
    const value = (instance.get() as { value?: string }).value;
    const list = (options.options ?? []) as readonly ListboxOption[];
    const selected = value === undefined ? undefined : list.find((option) => option.value === value);
    const label = typeof options.label === "string" ? options.label : "";
    const status = typeof options.status === "string" ? [options.status] : [];
    const listbox = part("list", [...sectionRows(part, api.sections()), part("create", [`Create “${api.createText()}”`])]);
    const content = part("content", [listbox, part("empty", ["No results"]), part("status", status)], { style: PANEL_STYLE });
    return [
      part("root", [
        part("icon", asChildren(selected?.icon), {}, { scope: "value" }),
        part("label", [label]),
        part("input"),
        part("trigger", [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["▾"] }]),
        part("clear", ["×"]),
      ]),
      portalled(content),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-combobox": InstanceType<typeof UiComboboxElement>;
  }
}
