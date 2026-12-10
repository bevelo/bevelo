// Internal list/option row rendering helpers shared across list-based custom elements.

import type { IndexedOption } from "@bevelo/core";
import { asChildren } from "./element";
import type { StrictElementContext } from "./element";
import type { StrictTreeChild } from "../strict/element";

/** Renders one option row with icon, label (optional part), and indicator. */
export function optionRow(
  part: StrictElementContext["part"],
  entry: IndexedOption,
  scopedItem = true,
): StrictTreeChild {
  const addr = scopedItem ? { index: entry.index, scope: "item" } : { index: entry.index };
  return part(
    "option",
    [
      part("icon", asChildren(entry.option.icon), {}, addr),
      scopedItem ? part("label", [entry.option.label], {}, addr) : entry.option.label,
      part("indicator", ["✓"], {}, addr),
    ],
    { key: entry.option.value },
    { index: entry.index },
  );
}

/** Renders grouped and ungrouped option rows from `sections`. */
export function sectionRows<Entry extends IndexedOption>(
  part: StrictElementContext["part"],
  sections: readonly { readonly group?: string | undefined; readonly options: readonly Entry[] }[],
  renderRow: (entry: Entry) => StrictTreeChild,
  renderGroupLabel?: (group: string, index: number) => StrictTreeChild | undefined,
): StrictTreeChild[] {
  const rows: StrictTreeChild[] = [];
  sections.forEach((section, index) => {
    if (section.group === undefined) {
      for (const entry of section.options) rows.push(renderRow(entry));
      return;
    }
    const label = renderGroupLabel
      ? renderGroupLabel(section.group, index)
      : part("label", [section.group], {}, { index, scope: "group" });
    rows.push(
      part(
        "group",
        [...(label === undefined ? [] : [label]), ...section.options.map(renderRow)],
        { key: `section:${index}` },
        { index },
      ),
    );
  });
  return rows;
}
