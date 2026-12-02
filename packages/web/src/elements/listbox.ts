// <bevelo-listbox> — strict custom element: an always-visible list of options with
// typeahead, single or multiple selection, and groups. Form-associated: the
// selected value (or each selected value) is submitted under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { listboxPrimitive } from "@bevelo/core/primitives/listbox";
import type { Child, IndexedOption, OptionSection } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiListboxElement = defineStrictElement(listboxPrimitive, {
  tag: "bevelo-listbox",
  form: formField("value"),
  bindings: { value: "text", defaultValue: "text" },
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, instance }) => {
    const row = (entry: IndexedOption): Child =>
      part(
        "option",
        [part("icon", asChildren(entry.option.icon), {}, { index: entry.index }), entry.option.label, part("indicator", ["✓"], {}, { index: entry.index })],
        { key: entry.option.value },
        { index: entry.index },
      );
    const rows: Child[] = [];
    (instance.api as { sections(): readonly OptionSection[] }).sections().forEach((section, index) => {
      if (section.group === undefined) rows.push(...section.options.map(row));
      else rows.push(part("group", section.options.map(row), { key: `section:${index}` }, { index }));
    });
    return [part("root", rows)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-listbox": InstanceType<typeof UiListboxElement>;
  }
}
