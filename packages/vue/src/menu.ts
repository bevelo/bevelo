// The Vue adapter for `Menu`: the primitive owns the tree,
// the typeahead, the hover intent, and the dismissal arbitration; core's slot
// bindings own every element concern (positioning, presence, roving focus, the
// context area); Vue owns the recursive vnode rendering.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, onBeforeUnmount, computed } from "vue";
import { menuCheckChange, menuPrimitive } from "@bevelo/core";
import type {
  PrimitiveMenuApi,
  PrimitiveMenuItem,
  PrimitiveMenuTreeNode,
  PrimitiveMenuCommandNode,
  PrimitiveMenuGroupNode,
  PrimitiveMenuSeparatorNode,
  PrimitiveMenuPanelNode,
  PanelPosition,
  Child,
} from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes } from "./describe";
import type { PropType, VNode, VNodeChild, SlotsType } from "vue";
import { vueOptions } from "./options";
import { placementProps, usePlacement } from "./placement";

const schema = vueOptions(menuPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

const BASE_STYLE = { position: "fixed", left: "0", top: "0" } as const;

// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export const Menu = defineComponent({
  name: "Menu",
  inheritAttrs: false,
  props: {
    ...schema.props,
    ...placementProps,
    open: { type: Boolean as PropType<boolean | undefined>, required: false, default: undefined },
    defaultOpen: { type: Boolean as PropType<boolean | undefined>, required: false, default: undefined },
    anchor: { type: Function, required: false },
    items: { type: Array, required: false },
    arrow: { type: Function, required: false },
    arrowPadding: { type: Number, required: false },
    container: { type: [Object, Function], required: false },
    label: { type: String, required: false },
    contextTrigger: { type: Function, required: false },
    closeOnSelect: { type: Boolean as PropType<boolean | undefined>, required: false, default: undefined },
    hoverDelay: { type: Number, required: false },
    schedule: { type: Function, required: false },
    controller: { type: Object, required: false },
    id: { type: String, required: false },
  },
  emits: {
    ...schema.emits,
    /** A checkbox row toggled: its next checked state and its id. */
    checkedChange: (_checked: boolean, _details: { readonly value: string }) => true,
    /** A radio row was chosen: its id. */
    change: (_value: string) => true,
  },
  slots: Object as SlotsType<{
    /** A checked checkbox item's mark; defaults to "✓". */
    checkIcon?: () => VNodeChild;
    /** A checked radio item's mark; defaults to "•". */
    radioIcon?: () => VNodeChild;
    /** A submenu item's arrow; defaults to "›". */
    submenuIcon?: () => VNodeChild;
  }>,
  setup(props, { attrs, slots, emit, expose }) {
    const resolved = usePlacement(props, "bottom-start");
    const placement = computed(() => resolved.value.placement);
    const rootPosition = computed<PanelPosition>(() => ({
      offset: resolved.value.offset,
      alignOffset: props.alignOffset,
      padding: resolved.value.padding,
      boundary: resolved.value.boundary,
      arrow: props.arrow,
      arrowPadding: props.arrowPadding,
    } as PanelPosition));

    const handle = usePrimitive(menuPrimitive, schema.bind(props, () => {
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
      if (props.inline !== undefined) options["inline"] = props.inline;
      options["modal"] = props.modal ?? "pointer";
      if (props.hoverDelay !== undefined) options["hoverDelay"] = props.hoverDelay;
      if (props.schedule !== undefined) options["schedule"] = props.schedule;
      // Always present, so a checkbox or radio row reports its change even when
      // nobody listens for `select`.
      options["onSelect"] = (id: string) => {
        emit("select", id);
        const change = menuCheckChange(
          (props.items as readonly PrimitiveMenuItem[] | undefined) ?? EMPTY_ITEMS,
          id,
          (key) => api.isChecked(key),
        );
        if (change?.kind === "checkbox") emit("checkedChange", change.checked, { value: change.value });
        else if (change?.kind === "radio") emit("change", change.value);
      };
      return options;
    }));
    const api = handle.api as unknown as PrimitiveMenuApi;
    expose({ api });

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
      renderPart(handle, "separator", { key: "separator:" + node.key }, undefined, { index: node.index });

    const renderGroup = (node: PrimitiveMenuGroupNode): any => {
      const children: VNodeChild[] = [];
      if (node.item.label !== "") {
        children.push(
          renderPart(handle, "label", { key: "label" }, node.item.label, { index: node.index }),
        );
      }
      children.push(h(Fragment, { key: "children" }, renderNodes(node.children)));
      return renderPart(handle, "group", { key: "group:" + node.key }, children, { index: node.index });
    };

    const renderItem = (node: PrimitiveMenuCommandNode): any => {
      const children: VNodeChild[] = [];
      if (node.kind === "checkbox" || node.kind === "radio") {
        children.push(
          renderPart(handle, "indicator", { key: "indicator" },
            node.kind === "radio" ? (slots.radioIcon?.() ?? "•") : (slots.checkIcon?.() ?? "✓"),
            { index: node.index }),
        );
      }
      const icon = node.item.icon;
      if (icon !== undefined && (icon as readonly Child[]).length > 0) {
        children.push(
          renderPart(handle, "icon", { key: "icon" },
            descriptionNodes(icon as readonly Child[]), { index: node.index }),
        );
      }
      children.push(h("span", { key: "label", "data-menu-label": "" }, node.item.label));
      if ((node.item.shortcut ?? "") !== "") {
        children.push(
          renderPart(handle, "shortcut", { key: "shortcut" }, node.item.shortcut, { index: node.index }),
        );
      }
      if (node.kind === "submenu") {
        children.push(
          renderPart(handle, "arrow", { key: "arrow" }, slots.submenuIcon?.() ?? "›", { index: node.index }),
        );
        if (node.panel !== undefined) {
          children.push(renderSubmenuPanel(node.panel, node.key));
        }
      }
      return renderPart(handle, "item", {
        key: "item:" + node.key,
      }, children, { index: node.index });
    };

    const renderSubmenuPanel = (panel: PrimitiveMenuPanelNode, itemKey: string): any =>
      renderPart(handle, "submenu", {
        key: "panel:" + itemKey,
      }, [h(Fragment, null, renderNodes(panel.children))], { index: panel.index, portal: true });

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
        style: props.inline === true
          ? ((attrs["style"] as object | undefined) ?? {})
          : { ...BASE_STYLE, ...((attrs["style"] as object | undefined) ?? {}) },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "style") continue;
        host[key] = value;
      }
      return renderPart(handle, "root", {
        ...host,
      }, children === null ? undefined : children);
    };
  },
});

/** Props for `Menu`. */
export type MenuProps = InstanceType<typeof Menu>["$props"];
