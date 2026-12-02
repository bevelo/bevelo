// <bevelo-menu> — strict custom element: the primitive owns the tree, typeahead
// and hover intent; core's slot bindings own every element concern
// (positioning, presence, roving focus, dismissal); the element owns the
// recursive description rendering.
//
// @experimental — the distribution's shape may change in any minor release.

import {
  menuPrimitive,
} from "@bevelo/core";
import type {
  PrimitiveMenuApi,
  PrimitiveMenuTreeNode,
  PrimitiveMenuCommandNode,
  PrimitiveMenuGroupNode,
  PrimitiveMenuSeparatorNode,
  PrimitiveMenuPanelNode,
  Child,
} from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

const BASE_STYLE = "position: fixed; left: 0; top: 0;";

function portalled(child: Child): Child {
  if (child !== null && typeof child === "object") {
    (child as { portal?: boolean }).portal = true;
  }
  return child;
}

export const UiMenuElement = defineStrictElement(menuPrimitive, {
  tag: "bevelo-menu",
  bindings: {
    open: "boolean",
    defaultOpen: "boolean",
    placement: "text",
    label: "text",
    closeOnSelect: "boolean",
    hoverDelay: "number",
  },
  events: {
    onSelect: "bevelo-select",
    onOpenChange: "bevelo-open-change",
  },
  compose: ({ part, instance, options }) => {
    const api = instance.api as unknown as PrimitiveMenuApi;
    const rootState = (instance.part("root") as { state?: { showing?: boolean } } | undefined)?.state ?? {};

    const renderNodes = (nodes: readonly PrimitiveMenuTreeNode[]): Child[] =>
      nodes.map((node) => {
        if (node.kind === "group") return renderGroup(node as PrimitiveMenuGroupNode);
        if (node.kind === "separator") return renderSeparator(node as PrimitiveMenuSeparatorNode);
        return renderItem(node as PrimitiveMenuCommandNode);
      });

    const renderSeparator = (node: PrimitiveMenuSeparatorNode): Child =>
      part("separator", [], { key: "separator:" + node.key }, { index: node.index });

    const renderGroup = (node: PrimitiveMenuGroupNode): Child => {
      const children: Child[] = [];
      if (node.item.label !== "") {
        children.push(part("label", [node.item.label], {}, { index: node.index }));
      }
      children.push(...renderNodes(node.children));
      return part("group", children, { key: "group:" + node.key }, { index: node.index });
    };

    const renderSubmenuPanel = (panel: PrimitiveMenuPanelNode, itemKey: string): Child => {
      return portalled(part(
        "submenu",
        renderNodes(panel.children),
        { key: "panel:" + itemKey, "data-menu-panel": panel.key },
        { index: panel.index },
      ));
    };

    const renderItem = (node: PrimitiveMenuCommandNode): Child => {
      const children: Child[] = [];
      if (node.kind === "checkbox" || node.kind === "radio") {
        children.push(part("indicator", [node.kind === "radio" ? "•" : "✓"], {}, { index: node.index }));
      }
      const icon = node.item.icon;
      if (icon !== undefined && (icon as readonly Child[]).length > 0) {
        children.push(part("icon", [...(icon as readonly Child[])], {}, { index: node.index }));
      }
      children.push({
        tag: "span",
        key: "label",
        attrs: { "data-menu-label": "" },
        children: [node.item.label],
      } as unknown as Child);
      if ((node.item.shortcut ?? "") !== "") {
        children.push(part("shortcut", [node.item.shortcut ?? ""], {}, { index: node.index }));
      }
      if (node.kind === "submenu") {
        children.push(part("arrow", ["›"], {}, { index: node.index }));
        if (node.panel !== undefined) {
          children.push(renderSubmenuPanel(node.panel, node.key));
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
    void options;
    return [portalled(part("root", children, { style: BASE_STYLE }))];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-menu": InstanceType<typeof UiMenuElement>;
  }
}
