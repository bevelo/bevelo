// <bevelo-menu> — strict custom element: the primitive owns the tree, typeahead
// and hover intent; core's slot bindings own every element concern
// (positioning, presence, roving focus, dismissal); the element owns the
// recursive description rendering. `side`, `align`, `offset`, `align-offset`
// and `padding` place the panel; a checkbox row's toggle reports
// `bevelo-checked-change` with `[checked, { value }]` and a radio row's choice
// reports `bevelo-change` with its id, after `bevelo-select`.
//
// @stable — follows semver.

import {
  menuCheckChange,
  menuPrimitive,
} from "@bevelo/core";
import type {
  PrimitiveMenuApi,
  PrimitiveMenuItem,
  PrimitiveMenuTreeNode,
  PrimitiveMenuCommandNode,
  PrimitiveMenuGroupNode,
  PrimitiveMenuSeparatorNode,
  PrimitiveMenuPanelNode,
} from "@bevelo/core";
import { reportEvent } from "../runtime/index";
import { defineStrictElement, portalled } from "../strict/element";
import type { StrictElementEvents } from "../strict/element";
import { PLACEMENT_BINDINGS, PLACEMENT_PROPERTIES, foldPlacement } from "../strict/placement";
import type { StrictTreeChild } from "../strict/element";

const BASE_STYLE = "position: fixed; left: 0; top: 0;";

export const UiMenuElement = defineStrictElement(menuPrimitive, {
  tag: "bevelo-menu",
  bindings: {
    open: "boolean",
    defaultOpen: "boolean",
    ...PLACEMENT_BINDINGS,
    label: "text",
    modal: "text",
    closeOnSelect: "boolean",
    hoverDelay: "number",
  },
  events: {
    onSelect: "bevelo-select",
    onOpenChange: "bevelo-open-change",
  },
  properties: PLACEMENT_PROPERTIES,
  mapOptions: (options, host) => ({
    ...foldPlacement(options, host, { placement: "bottom-start" }),
    modal: options["modal"] === undefined
      ? "pointer"
      : options["modal"] === "" || options["modal"] === "true" || options["modal"] === true
        ? true
        : options["modal"] === "pointer"
          ? "pointer"
          : false,
  }),
  bind: (host, instance) => {
    // A selection is reported first; a checkable row's change follows it, read
    // after the kernel applied the selection.
    const onSelect = (event: Event): void => {
      const id = (event as CustomEvent<unknown>).detail;
      if (typeof id !== "string") return;
      const api = instance.api as unknown as PrimitiveMenuApi;
      const items = (instance.options() as { items?: readonly PrimitiveMenuItem[] }).items ?? [];
      const change = menuCheckChange(items, id, (key) => api.isChecked(key));
      if (change?.kind === "checkbox") {
        reportEvent(host, "bevelo-checked-change", [change.checked, { value: change.value }]);
      } else if (change?.kind === "radio") {
        reportEvent(host, "bevelo-change", [change.value]);
      }
    };
    host.addEventListener("bevelo-select", onSelect);
    return () => host.removeEventListener("bevelo-select", onSelect);
  },
  compose: ({ part, instance, options }) => {
    const api = instance.api as unknown as PrimitiveMenuApi;
    const rootState = (instance.part("root") as { state?: { showing?: boolean } } | undefined)?.state ?? {};
    const submenuPanels: StrictTreeChild[] = [];

    const renderNodes = (nodes: readonly PrimitiveMenuTreeNode[]): StrictTreeChild[] =>
      nodes.map((node) => {
        if (node.kind === "group") return renderGroup(node as PrimitiveMenuGroupNode);
        if (node.kind === "separator") return renderSeparator(node as PrimitiveMenuSeparatorNode);
        return renderItem(node as PrimitiveMenuCommandNode);
      });

    const renderSeparator = (node: PrimitiveMenuSeparatorNode): StrictTreeChild =>
      part("separator", [], { key: "separator:" + node.key }, { index: node.index });

    const renderGroup = (node: PrimitiveMenuGroupNode): StrictTreeChild => {
      const children: StrictTreeChild[] = [];
      if (node.item.label !== "") {
        children.push(part("label", [node.item.label], {}, { index: node.index }));
      }
      children.push(...renderNodes(node.children));
      return part("group", children, { key: "group:" + node.key }, { index: node.index });
    };

    const renderSubmenuPanel = (panel: PrimitiveMenuPanelNode, itemKey: string): StrictTreeChild => {
      return portalled(part(
        "submenu",
        renderNodes(panel.children),
        { key: "panel:" + itemKey, "data-menu-panel": panel.key },
        { index: panel.index },
      ));
    };

    const renderItem = (node: PrimitiveMenuCommandNode): StrictTreeChild => {
      const children: StrictTreeChild[] = [];
      if (node.kind === "checkbox" || node.kind === "radio") {
        children.push(part("indicator", [node.kind === "radio" ? "•" : "✓"], {}, { index: node.index }));
      }
      const icon = node.item.icon;
      if (icon !== undefined && icon.length > 0) {
        children.push(part("icon", [...icon], {}, { index: node.index }));
      }
      children.push({
        tag: "span",
        key: "label",
        attrs: { "data-menu-label": "" },
        children: [node.item.label],
      });
      if ((node.item.shortcut ?? "") !== "") {
        children.push(part("shortcut", [node.item.shortcut ?? ""], {}, { index: node.index }));
      }
      if (node.kind === "submenu") {
        children.push(part("arrow", ["›"], {}, { index: node.index }));
        if (node.panel !== undefined) {
          submenuPanels.push(renderSubmenuPanel(node.panel, node.key));
        }
      }
      return part(
        "item",
        children,
        { key: "item:" + node.key, "data-menu-key": node.key },
        { index: node.index },
      );
    };

    const children = rootState.showing === true ? renderNodes(api.nodes()) : [];
    const rootAttrs = options["inline"] === true ? {} : { style: BASE_STYLE };
    return [part("root", children, rootAttrs), ...submenuPanels];
  },
});

/** The events `<bevelo-menu>` dispatches, with their `detail` types. */
export type UiMenuEventMap = StrictElementEvents<typeof UiMenuElement> & {
  /** A checkbox row toggled: `[checked, { value }]`. */
  readonly "bevelo-checked-change": CustomEvent<readonly [boolean, { readonly value: string }]>;
  /** A radio row was chosen: its id. */
  readonly "bevelo-change": CustomEvent<string>;
};

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-menu": InstanceType<typeof UiMenuElement>;
  }
}
