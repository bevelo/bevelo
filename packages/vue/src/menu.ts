// The Vue adapter for `Menu` on the headless path: the primitive owns the tree,
// the typeahead, the hover intent, and the dismissal arbitration; core's slot
// bindings own every element concern (positioning, presence, roving focus, the
// context area); Vue owns the recursive vnode rendering.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, onBeforeUnmount, computed } from "vue";
import { menuPrimitive, resolvePlacement } from "@ui-kit/core";
import type {
  PrimitiveMenuApi,
  PrimitiveMenuTreeNode,
  PrimitiveMenuCommandNode,
  PrimitiveMenuGroupNode,
  PrimitiveMenuSeparatorNode,
  PrimitiveMenuPanelNode,
  PanelPosition,
  Child,
} from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes } from "./describe";
import type { VNode } from "vue";

const BASE_STYLE = { position: "fixed", left: "0", top: "0" } as const;

// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export const Menu = defineComponent({
  name: "Menu",
  inheritAttrs: false,
  props: {
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    anchor: { type: Function, required: false },
    items: { type: Array, required: false },
    placement: { type: String, required: false },
    side: { type: String, required: false },
    align: { type: String, required: false },
    sideOffset: { type: Number, required: false },
    alignOffset: { type: Number, required: false },
    collisionPadding: { type: [Number, Object], required: false },
    collisionBoundary: { type: [Object, Array], required: false },
    arrow: { type: Function, required: false },
    arrowPadding: { type: Number, required: false },
    container: { type: [Object, Function], required: false },
    label: { type: String, required: false },
    contextTrigger: { type: Function, required: false },
    closeOnSelect: { type: Boolean, required: false, default: undefined },
    hoverDelay: { type: Number, required: false },
    schedule: { type: Function, required: false },
    controller: { type: Object, required: false },
    id: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const resolved = computed(() =>
      resolvePlacement({
        placement: props.placement as never,
        side: props.side as never,
        align: props.align as never,
        sideOffset: props.sideOffset,
        alignOffset: props.alignOffset,
        collisionPadding: props.collisionPadding as never,
        collisionBoundary: props.collisionBoundary as never,
        defaultPlacement: "bottom-start",
      }),
    );
    const placement = computed(() => resolved.value.placement);
    const rootPosition = computed<PanelPosition>(() => ({
      offset: resolved.value.offset,
      alignOffset: props.alignOffset,
      padding: resolved.value.padding,
      boundary: resolved.value.boundary,
      arrow: props.arrow as never,
      arrowPadding: props.arrowPadding,
    } as PanelPosition));

    const handle = usePrimitive(menuPrimitive, () => {
      const options: Record<string, unknown> = { items: props.items ?? EMPTY_ITEMS };
      if (props.open !== undefined) options["open"] = props.open;
      if (props.defaultOpen !== undefined) options["defaultOpen"] = props.defaultOpen;
      if (props.anchor !== undefined) options["anchor"] = props.anchor;
      options["placement"] = placement.value;
      // A thunk, not the object: the kernel's payload diff exempts function
      // identities, and a fresh object would resynchronize state every pass.
      options["position"] = () => rootPosition.value;
      if (props.label !== undefined) options["label"] = props.label;
      if (props.closeOnSelect !== undefined) options["closeOnSelect"] = props.closeOnSelect;
      if (props.hoverDelay !== undefined) options["hoverDelay"] = props.hoverDelay;
      if (props.schedule !== undefined) options["schedule"] = props.schedule;
      options["onSelect"] = attrs["onSelect"];
      options["onOpenChange"] = attrs["onOpenChange"];
      return options;
    });
    const api = handle.api as unknown as PrimitiveMenuApi;

    // A controller is the host's imperative handle on the primitive api:
    // written once here, cleared on unmount, the way React's controller
    // attachment works.
    const controller = props.controller as { api?: PrimitiveMenuApi } | undefined;
    if (controller !== undefined) {
      controller.api = api;
    }
    onBeforeUnmount(() => {
      if (controller !== undefined) {
        delete controller.api;
      }
    });

    // ---- Recursive tree rendering ----
    const renderNodes = (nodes: readonly PrimitiveMenuTreeNode[]): VNode[] =>
      nodes.map((node) => {
        if (node.kind === "group") {
          return renderGroup(node as PrimitiveMenuGroupNode);
        }
        if (node.kind === "separator") {
          return renderSeparator(node as PrimitiveMenuSeparatorNode);
        }
        return renderItem(node as PrimitiveMenuCommandNode);
      });

    const renderSeparator = (node: PrimitiveMenuSeparatorNode): any =>
      renderPart(handle as never, "separator", { key: "separator:" + node.key }, undefined, { index: node.index });

    const renderGroup = (node: PrimitiveMenuGroupNode): any => {
      const children: unknown[] = [];
      if (node.item.label !== "") {
        children.push(
          renderPart(handle as never, "label", { key: "label" }, node.item.label, { index: node.index }),
        );
      }
      children.push(h(Fragment, { key: "children" }, renderNodes(node.children) as never));
      return renderPart(handle as never, "group", { key: "group:" + node.key }, children as never, { index: node.index });
    };

    const renderItem = (node: PrimitiveMenuCommandNode): any => {
      const children: unknown[] = [];
      if (node.kind === "checkbox" || node.kind === "radio") {
        children.push(
          renderPart(handle as never, "indicator", { key: "indicator" },
            node.kind === "radio" ? "•" : "✓", { index: node.index }),
        );
      }
      const icon = node.item.icon;
      if (icon !== undefined && (icon as readonly Child[]).length > 0) {
        children.push(
          renderPart(handle as never, "icon", { key: "icon" },
            descriptionNodes(icon as readonly Child[]) as never, { index: node.index }),
        );
      }
      children.push(h("span", { key: "label", "data-menu-label": "" }, node.item.label));
      if ((node.item.shortcut ?? "") !== "") {
        children.push(
          renderPart(handle as never, "shortcut", { key: "shortcut" }, node.item.shortcut, { index: node.index }),
        );
      }
      if (node.kind === "submenu") {
        children.push(
          renderPart(handle as never, "arrow", { key: "arrow" }, "›", { index: node.index }),
        );
        if (node.panel !== undefined) {
          children.push(renderSubmenuPanel(node.panel, node.key));
        }
      }
      return renderPart(handle as never, "item", {
        key: "item:" + node.key,
      }, children as never, { index: node.index });
    };

    const renderSubmenuPanel = (panel: PrimitiveMenuPanelNode, itemKey: string): any =>
      renderPart(handle as never, "submenu", {
        key: "panel:" + itemKey,
      }, [h(Fragment, null, renderNodes(panel.children) as never)], { index: panel.index, portal: true });

    const containerElement =
      typeof props.container === "function" ? (props.container as () => HTMLElement)() : (props.container as HTMLElement | undefined);
    if (containerElement !== undefined) {
      providePortalTarget(containerElement);
    }

    return () => {
      void handle.revision.value;
      // `showing` is the root part's state, not the instance's: it folds the
      // presence phase into whether the tree renders at all.
      const rootState = (handle.part("root") as { state?: { showing?: boolean } } | undefined)?.state ?? {};
      const children = rootState.showing === true
        ? renderNodes(api.nodes())
        : null;

      const host: Record<string, unknown> = {
        id: props.id,
        style: { ...BASE_STYLE, ...((attrs["style"] as object | undefined) ?? {}) },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onSelect" || key === "onOpenChange" || key === "style") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", {
        ...host,
      }, children === null ? undefined : children as never, { portal: true });
    };
  },
});

/** Props for `Menu`. */
export type MenuProps = InstanceType<typeof Menu>["$props"];
