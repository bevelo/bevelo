// <bevelo-command> — strict custom element: a command palette portalled into the
// layer root, with a search input, the matching commands in their groups and
// a result count. `bevelo-run` reports the chosen command id; `open-shortcut`
// toggles it from the keyboard. Light-DOM children render below the list.
//
// @experimental — the distribution's shape may change in any minor release.

import { commandPrimitive } from "@bevelo/core/primitives/command";
import type { Child, CommandItem } from "@bevelo/core";
import { asChildren, defineStrictElement, portalled } from "../strict/element";

interface CommandMatch {
  readonly group: { readonly id: string; readonly label: string };
  readonly items: readonly CommandItem[];
}

export const UiCommandElement = defineStrictElement(commandPrimitive, {
  tag: "bevelo-command",
  events: {
    onRun: "bevelo-run",
    onOpenChange: "bevelo-open-change",
    onInput: "bevelo-input",
  },
  compose: ({ part, slot, instance }) => {
    const api = instance.api as { matches(): readonly CommandMatch[]; count(): number };
    const total = api.count();
    const count = total === 1 ? "1 command" : `${total} commands`;
    const groups: Child[] = api.matches().map((match, groupIndex) => {
      const items = match.items.map((item, index) => {
        const address = { index, scope: String(groupIndex) };
        return part(
          "option",
          [
            item.icon === undefined ? null : part("item-icon", asChildren(item.icon), {}, address),
            part("option-label", [item.label], {}, address),
            part("option-shortcut", [item.shortcut ?? ""], {}, address),
          ],
          { key: item.id },
          address,
        );
      });
      const heading = part("group-label", [match.group.label], {}, { index: groupIndex });
      return part("group", [heading, ...items], { key: match.group.id }, { index: groupIndex });
    });
    const list = part("list", [...groups, total === 0 ? part("empty", ["No commands found"]) : null]);
    const body: Child = { tag: "div", key: "body", attrs: { "data-slot": "panel-content", style: "display: contents" }, children: slot as never };
    return [portalled(part("root", [part("input"), part("status", total > 0 ? [count] : []), list, body]))];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-command": InstanceType<typeof UiCommandElement>;
  }
}
