// <bevelo-mention-menu> — strict custom element: a text field (a textarea, or an
// input with `field="input"`) that opens a suggestion panel when the trigger
// character is typed. The panel portals into the layer root; `bevelo-select`
// reports the inserted mention and `bevelo-text-change` the field's text.
//
// @stable — follows semver.

import { mentionMenuPrimitive } from "@bevelo/core/primitives/mention-menu";
import { asChildren, defineStrictElement, portalled } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

interface MentionEntry {
  readonly item: { readonly id: string; readonly label: string; readonly description?: string; readonly icon?: StrictTreeChild };
}

interface MentionSection {
  readonly group?: string;
  readonly options: readonly { readonly index: number }[];
}

export const UiMentionMenuElement = defineStrictElement(mentionMenuPrimitive, {
  tag: "bevelo-mention-menu",
  events: {
    onTextChange: "bevelo-text-change",
    onSelect: "bevelo-select",
    onOpenChange: "bevelo-open-change",
  },
  compose: ({ part, instance, options }) => {
    const api = instance.api as { entries(): readonly MentionEntry[]; sections(): readonly MentionSection[] };
    const entries = api.entries();
    const sections: StrictTreeChild[] = api.sections().map((section, sectionIndex) => {
      const rows = section.options.map((option) => {
        const entry = entries[option.index];
        if (entry === undefined) return null;
        const address = { index: option.index };
        return part(
          "item",
          [
            entry.item.icon === undefined ? null : part("icon", asChildren(entry.item.icon), {}, address),
            part("label", [entry.item.label], {}, address),
            part("hint", [entry.item.description ?? ""], {}, address),
          ],
          { key: "item:" + entry.item.id },
          address,
        );
      });
      const address = { index: sectionIndex };
      const body =
        section.group === undefined ? rows : [part("group", [part("group-label", [section.group], {}, address), ...rows], {}, address)];
      return { tag: "div", key: "section:" + sectionIndex, attrs: { style: "display: contents" }, children: [part("separator", [], {}, address), ...body] };
    });
    const status = typeof options.status === "string" && options.status !== "" ? [options.status] : [];
    const panel = part("panel", [part("status", status), part("empty", ["No matches"]), part("list", sections)]);
    return [part("root", [part("input", [], { tag: options.field === "input" ? "input" : "textarea" })]), portalled(panel)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-mention-menu": InstanceType<typeof UiMentionMenuElement>;
  }
}
