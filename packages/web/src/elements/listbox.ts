// <bevelo-listbox> — strict custom element: an always-visible list of options with
// typeahead, single or multiple selection, and groups. Form-associated: the
// selected value (or each selected value) is submitted under the host's `name`.
//
// `read-only` keeps the selection while the arrows still move, `orientation`
// is written as `data-orientation`, `group-labels` draws each group's heading
// (hidden from assistive technology: the group is named by its `aria-label`),
// `bevelo-highlight` reports the keyboard's row, and `api` adds `focus`,
// `selectAll` and `clear`.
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
  bind: (host, instance) => {
    const api = instance.api as PrimitiveListboxApi;
    const options = (): { readOnly?: boolean; onHighlight?: (value: string | undefined, details: { index: number }) => void } =>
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
    // Read-only refuses the gestures that select; the arrows still move.
    const refuse = (event: Event): void => {
      if (options().readOnly !== true) return;
      const key = event instanceof KeyboardEvent ? event.key : undefined;
      const selects =
        event.type === "click"
          ? (event.target as Element).closest('[role="option"]') !== null
          : key === "Enter" || key === " " || ((key === "a" || key === "A") && ((event as KeyboardEvent).ctrlKey || (event as KeyboardEvent).metaKey));
      if (!selects) return;
      event.preventDefault();
      event.stopPropagation();
    };
    host.addEventListener("click", refuse, true);
    host.addEventListener("keydown", refuse, true);
    return () => {
      for (const stop of stops) stop();
      host.removeEventListener("click", refuse, true);
      host.removeEventListener("keydown", refuse, true);
    };
  },
  compose: ({ part, instance, options }) => {
    const extra = options as { readOnly?: boolean; orientation?: string; groupLabels?: boolean };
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
    return [
      part("root", rows, {
        ...(extra.orientation === undefined ? {} : { "data-orientation": extra.orientation }),
        ...(extra.readOnly === true ? { "aria-readonly": "true", "data-readonly": "" } : {}),
      }),
    ];
  },
});

/** The api `<bevelo-listbox>` exposes: the primitive's, plus focus, selectAll and clear. */
export type ListboxElementApi = PrimitiveListboxApi & { focus(): void; selectAll(): void; clear(): void };

/** `bevelo-highlight` detail: the highlighted value and its position. */
export type ListboxHighlightDetail = [value: string | undefined, details: { readonly index: number }];

Object.defineProperty(UiListboxElement.prototype, "api", {
  configurable: true,
  get(this: HTMLElement & { instance: { api: PrimitiveListboxApi; options(): { multiple?: boolean } } | undefined }): ListboxElementApi {
    const inner = this.instance;
    if (inner === undefined) throw new Error("bevelo-listbox is not connected");
    const api = inner.api;
    const multiple = inner.options().multiple === true;
    return {
      ...api,
      focus: () => this.querySelector<HTMLElement>('[role="listbox"]')?.focus(),
      selectAll: () => {
        const all = api
          .entries()
          .filter((entry) => entry.option.disabled !== true)
          .map((entry) => entry.option.value);
        api.writeSelection(all, multiple ? all : (all[0] ?? ""));
      },
      clear: () => api.writeSelection([], multiple ? [] : ""),
    };
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-listbox": InstanceType<typeof UiListboxElement>;
  }
}
