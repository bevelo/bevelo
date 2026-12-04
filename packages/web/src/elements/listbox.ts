// <bevelo-listbox> — strict custom element: an always-visible list of options with
// typeahead, single or multiple selection, and groups. Form-associated: the
// selected value (or each selected value) is submitted under the host's `name`.
//
// `read-only` keeps the selection while the arrows still move, `group-labels`
// draws each group's heading (hidden from assistive technology: the group is
// named by its `aria-label`), `bevelo-highlight` reports the keyboard's row,
// and `api` adds `focus`.
//
// @stable — follows semver.

import { listboxPrimitive } from "@bevelo/core/primitives/listbox";
import type { Child, IndexedOption, OptionSection, PrimitiveListboxApi } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiListboxElement = defineStrictElement(listboxPrimitive, {
  tag: "bevelo-listbox",
  form: formField("value"),
  bindings: { value: "text", defaultValue: "text", readOnly: "boolean", orientation: "text", groupLabels: "boolean" },
  events: {
    onChange: "bevelo-change",
    onHighlight: "bevelo-highlight",
  },
  extendApi: (base): ListboxElementApi => {
    const api = base as PrimitiveListboxApi;
    return {
      ...api,
      focus: () => api.requestFocus(),
    };
  },
  bind: (_host, instance) => {
    const api = instance.api as PrimitiveListboxApi;
    const options = (): { onHighlight?: (value: string | undefined, details: { index: number }) => void } =>
      instance.options() as never;
    // The keyboard's row changes on the live channel as well as the render one.
    let highlighted = api.activeValue();
    const report = (): void => {
      const next = api.activeValue();
      if (next === highlighted) return;
      highlighted = next;
      options().onHighlight?.(next, { index: api.activeIndex() ?? -1 });
    };
    const stops = [instance.subscribe(report), instance.subscribeLive(report)];
    return () => {
      for (const stop of stops) stop();
    };
  },
  compose: ({ part, instance, options }) => {
    const extra = options as { groupLabels?: boolean };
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
      else {
        const heading: Child[] =
          extra.groupLabels === true
            ? [{ tag: "div", key: "label", attrs: { "data-part": "label", "data-scope": "group", "aria-hidden": "true" }, children: [section.group] } as Child]
            : [];
        rows.push(part("group", [...heading, ...section.options.map(row)], { key: `section:${index}` }, { index }));
      }
    });
    return [part("root", rows)];
  },
});

/** The api `<bevelo-listbox>` exposes: the primitive's (`selectAll`, `clear`, ...), plus focus. */
export type ListboxElementApi = PrimitiveListboxApi & { focus(): void };

/** `bevelo-highlight` detail: the highlighted value and its position. */
export type ListboxHighlightDetail = [value: string | undefined, details: { readonly index: number }];

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-listbox": InstanceType<typeof UiListboxElement>;
  }
}
