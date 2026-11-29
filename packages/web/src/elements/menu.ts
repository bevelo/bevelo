// <ui-menu> — strict custom element: the primitive owns the tree, typeahead
// and hover intent; core's panel bindings own positioning, presence and
// roving; the element owns the recursive description rendering and the panel
// runtimes. Where Vue threads element refs through closures, this element
// writes the node key onto the part as a data attribute and rebuilds the
// runtime store by query after each render — same store, same contract.
//
// @experimental — the distribution's shape may change in any minor release.

import {
  menuPrimitive,
  resolvePlacement,
  createMenuPanel,
  createPanelHandlers,
  bindLayerPresence,
  isInsideMenu,
  whenSettled,
  MENU_ROOT_KEY,
  MENU_SUBMENU_PLACEMENT,
} from "@ui-kit/core";
import type {
  PrimitiveMenuApi,
  PrimitiveMenuTreeNode,
  PrimitiveMenuCommandNode,
  PrimitiveMenuGroupNode,
  PrimitiveMenuSeparatorNode,
  PrimitiveMenuPanelNode,
  MenuRuntimeStore,
  KeyboardContext,
  DismissReason,
  LayerPresence,
  Child,
} from "@ui-kit/core";
import { defineStrictElement } from "../strict/element";

const BASE_STYLE = "position: fixed; left: 0; top: 0;";

function portalled(child: Child): Child {
  if (child !== null && typeof child === "object") {
    (child as { portal?: boolean }).portal = true;
  }
  return child;
}

interface PanelRuntime {
  readonly key: string;
  readonly binding: ReturnType<typeof createMenuPanel>;
  readonly context: KeyboardContext;
  readonly handlers: unknown;
  element: HTMLElement | null;
  exiting: boolean;
  isRoot: boolean;
  anchor: () => Element | undefined;
  wait: (() => void) | null;
}

interface MenuTracking {
  store: MenuRuntimeStore;
  runtimes: Map<string, PanelRuntime>;
  treePanels: Map<string, { exiting: boolean }>;
  presence: { element: HTMLElement; presence: LayerPresence } | null;
  wasOpen: boolean;
  runtimeFor: (key: string, isRoot: boolean) => PanelRuntime;
}

export const UiMenuElement = defineStrictElement(menuPrimitive, {
  tag: "ui-menu",
  bindings: {
    open: "boolean",
    defaultOpen: "boolean",
    placement: "text",
    label: "text",
    closeOnSelect: "boolean",
    hoverDelay: "number",
  },
  events: {
    onSelect: "ui-select",
    onOpenChange: "ui-open-change",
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
  bind: (host, instance) => {
    const api = instance.api as unknown as PrimitiveMenuApi;
    const store: MenuRuntimeStore = { items: new Map(), panels: new Map(), engines: new Map() };
    const tracking: MenuTracking = {
      store,
      runtimes: new Map(),
      treePanels: new Map(),
      presence: null,
      wasOpen: false,
      runtimeFor: () => {
        throw new Error("runtimeFor assigned after construction");
      },
    };
    const runtimeFor = (key: string, isRoot: boolean): PanelRuntime => {
      let runtime = tracking.runtimes.get(key);
      if (runtime === undefined) {
        const binding = createMenuPanel(key, store);
        const context: KeyboardContext = {
          api,
          store,
          panelKey: key,
          isRoot,
          panel: () => runtime!.element,
        };
        runtime = {
          key,
          binding,
          context,
          handlers: createPanelHandlers(() => context),
          element: null,
          exiting: false,
          isRoot,
          anchor: () => undefined,
          wait: null,
        };
        tracking.runtimes.set(key, runtime);
      }
      return runtime;
    };
    tracking.runtimeFor = runtimeFor;
    runtimeFor(MENU_ROOT_KEY, true);
    (host as unknown as { __menu?: MenuTracking }).__menu = tracking;
    return () => {
      for (const runtime of [...tracking.runtimes.values()]) {
        runtime.wait?.();
        runtime.binding.dispose();
      }
      tracking.runtimes.clear();
      tracking.presence?.presence.stop();
      tracking.presence = null;
      api.cancel();
    };
  },
  afterRender: (host, instance) => {
    const tracking = (host as unknown as { __menu?: MenuTracking }).__menu;
    if (tracking === undefined) return;
    const api = instance.api as unknown as PrimitiveMenuApi;
    const options = instance.options() as { placement?: string; anchor?: () => Element | undefined };
    const state = instance.get() as { open?: boolean };
    const { store, runtimes, treePanels } = tracking;

    const resolved = resolvePlacement({
      placement: options.placement as never,
      defaultPlacement: "bottom-start",
    });

    // Rebuild the store from the rendered DOM: item keys and panel keys were
    // written as data attributes by the composition.
    const container = host.ownerDocument.querySelector('[data-portal="ui-menu"]');
    store.items.clear();
    store.panels.clear();
    treePanels.clear();
    if (container !== null) {
      for (const item of container.querySelectorAll<HTMLElement>("[data-menu-key]")) {
        store.items.set(item.getAttribute("data-menu-key") ?? "", item);
      }
      for (const panel of container.querySelectorAll<HTMLElement>("[data-menu-panel]")) {
        store.panels.set(panel.getAttribute("data-menu-panel") ?? "", panel);
        treePanels.set(panel.getAttribute("data-menu-panel") ?? "", {
          exiting: panel.getAttribute("data-state") === "closed",
        });
      }
    }
    // The root panel is the first element child of the portal container.
    const rootPanel = container?.firstElementChild instanceof HTMLElement ? container.firstElementChild : null;
    if (rootPanel !== null) {
      store.panels.set(MENU_ROOT_KEY, rootPanel);
    }

    const isInside = (target: unknown): boolean =>
      isInsideMenu(target as EventTarget | null, store, options.anchor?.(), null);

    const rootDismiss = (reason: DismissReason, event: Event): boolean => {
      if (reason === "escape-key") {
        api.close();
        return true;
      }
      if (isInside(event.target)) return false;
      api.close();
      return true;
    };
    const submenuDismiss = (reason: DismissReason, event: Event): boolean => {
      if (reason === "escape-key") {
        api.closeSubmenu();
        return true;
      }
      if (isInside(event.target)) {
        api.closeSubmenu();
        return false;
      }
      api.close();
      return true;
    };

    const runtimeFor = tracking.runtimeFor;

    // Root panel sync.
    const rootRuntime = runtimes.get(MENU_ROOT_KEY);
    if (rootRuntime !== undefined) {
      rootRuntime.element = rootPanel;
      rootRuntime.anchor = () => options.anchor?.();
      rootRuntime.binding.sync({
        element: rootRuntime.element,
        active: state.open === true,
        anchor: rootRuntime.anchor(),
        placement: resolved.placement,
        position: {
          offset: resolved.offset,
          padding: resolved.padding,
          boundary: resolved.boundary,
        } as never,
        onDismiss: rootDismiss,
        handlers: rootRuntime.handlers as never,
      });
    }

    // Submenu panels.
    for (const [key, meta] of treePanels) {
      const runtime = runtimeFor(key, false);
      if (runtime === undefined) continue;
      runtime.exiting = meta.exiting;
      runtime.element = store.panels.get(key) ?? null;
      runtime.anchor = () => store.items.get(key) ?? undefined;
      runtime.binding.sync({
        element: runtime.element,
        active: !meta.exiting,
        anchor: runtime.anchor(),
        placement: MENU_SUBMENU_PLACEMENT,
        position: undefined,
        onDismiss: submenuDismiss,
        handlers: runtime.handlers as never,
      });
      if (!meta.exiting) {
        runtime.wait?.();
        runtime.wait = null;
      } else if (runtime.element === null) {
        api.endSubmenuExit(key);
      } else if (runtime.wait === null) {
        const node = runtime.element;
        runtime.wait = whenSettled(node, () => {
          runtime.wait = null;
          api.endSubmenuExit(key);
        });
      }
    }

    // Root presence.
    if (rootPanel === null) {
      tracking.presence?.presence.stop();
      tracking.presence = null;
    } else {
      if (tracking.presence === null || tracking.presence.element !== rootPanel) {
        tracking.presence?.presence.stop();
        tracking.presence = {
          element: rootPanel,
          presence: bindLayerPresence(rootPanel, {
            isOpen: () => api.isOpen(),
            phase: (next) => api.setPhase(next),
          }),
        };
      }
      tracking.presence.presence.update();
    }
    tracking.wasOpen = api.isOpen();
  },
});
