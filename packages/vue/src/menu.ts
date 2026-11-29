// The Vue adapter for `Menu` on the headless path: the primitive owns the tree,
// the typeahead, the hover intent, and the dismissal arbitration; core's panel
// bindings own positioning, presence, and keyboard roving; Vue owns the
// recursive vnode rendering, the context-menu surface binding, and the point
// anchor a right-click needs (a zero-sized fixed marker in the layer root).
//
// @stable — follows semver.

import { defineComponent, h, Fragment, ref, watchPostEffect, onBeforeUnmount, computed } from "vue";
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
import {
  POINT_ANCHOR_ATTRIBUTE,
  bindSurface,
  pointAnchor,
  writeSurface,
  type SurfaceAction,
} from "@ui-kit/core/bindings/menu-panel";
import type {
  PrimitiveMenuApi,
  PrimitiveMenuTreeNode,
  PrimitiveMenuCommandNode,
  PrimitiveMenuGroupNode,
  PrimitiveMenuSeparatorNode,
  PrimitiveMenuPanelNode,
  MenuRuntimeStore,
  MenuPanel,
  KeyboardContext,
  DismissReason,
  LayerPresence,
  PanelPosition,
  Child,
} from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes } from "./describe";
import type { VNode } from "vue";

const BASE_STYLE = { position: "fixed", left: "0", top: "0" } as const;

/** One submenu or root panel's runtime: its positioning binding, keyboard
 * handlers, and the exit-settlement waiter. Managed imperatively against the
 * render-pass metadata, since panels come and go with the tree. */
interface PanelRuntime {
  readonly key: string;
  readonly binding: MenuPanel;
  readonly context: KeyboardContext;
  readonly handlers: unknown;
  element: HTMLElement | null;
  exiting: boolean;
  isRoot: boolean;
  placement: unknown;
  position: PanelPosition | undefined;
  anchor: () => Element | undefined;
  wait: (() => void) | null;
}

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
      const options: Record<string, unknown> = { items: props.items ?? [] };
      if (props.open !== undefined) options["open"] = props.open;
      if (props.defaultOpen !== undefined) options["defaultOpen"] = props.defaultOpen;
      if (props.anchor !== undefined) options["anchor"] = props.anchor;
      options["placement"] = placement.value;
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

    const store: MenuRuntimeStore = { items: new Map(), panels: new Map(), engines: new Map() };

    const panelElement = ref<HTMLElement | null>(null);
    const contextAnchor = ref<Element | null>(null);
    const surfaceElement = ref<HTMLElement | null>(null);
    let surfaceWritten: Map<string, string | null> | null = null;
    let surfaceRelease: (() => void) | null = null;

    const isInside = (target: unknown): boolean =>
      isInsideMenu(target as EventTarget | null, store, (props.anchor as (() => Element | undefined) | undefined)?.(), surfaceElement.value as HTMLElement | null);

    // The root panel's dismissal: escape closes everything; a press inside the
    // menu family (any panel, the anchor, the context surface) is not a dismissal.
    const rootDismiss = (reason: DismissReason, event: Event): boolean => {
      if (reason === "escape-key") {
        api.close();
        return true;
      }
      if (isInside(event.target)) {
        return false;
      }
      api.close();
      return true;
    };
    // A submenu's dismissal closes only itself when the press stays inside the
    // family; outside, the whole menu closes.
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

    // ---- Panel runtimes, keyed by panel key. Created on demand as the tree
    // renders panels, disposed when their panel leaves the DOM. ----
    const runtimes = new Map<string, PanelRuntime>();
    const runtimeFor = (key: string, isRoot: boolean): PanelRuntime => {
      let runtime = runtimes.get(key);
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
          placement: isRoot ? placement.value : MENU_SUBMENU_PLACEMENT,
          position: undefined,
          anchor: () => undefined,
          wait: null,
        };
        runtimes.set(key, runtime);
      }
      return runtime;
    };
    const disposeRuntime = (runtime: PanelRuntime): void => {
      runtime.wait?.();
      runtime.wait = null;
      runtime.binding.dispose();
      runtimes.delete(runtime.key);
    };

    // Render-pass metadata: which panel keys the current tree carries, with
    // their exit state. Refreshed on every render; the post-effect syncs.
    const treePanels = new Map<string, { exiting: boolean }>();

    const rootRuntime = runtimeFor(MENU_ROOT_KEY, true);

    let presence: { element: HTMLElement; presence: LayerPresence } | null = null;
    let wasOpen = false;

    const surfaceAction: { current: SurfaceAction } = {
      current: {
        openFromContext: () => {},
      },
    };
    surfaceAction.current = {
      openFromContext(next: Element): void {
        api.cancel();
        const previous = contextAnchor.value;
        if (previous !== null && previous !== next && previous.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
          (previous as HTMLElement).remove();
        }
        contextAnchor.value = next;
        if (api.isOpen()) {
          // The panel is already up: re-anchor it at once, outside a render.
          syncPanels();
          return;
        }
        api.open("context-menu");
      },
    };

    function syncPanels(): void {
      const state = handle.state as unknown as { open?: boolean; contextOpen?: boolean };
      // Root panel.
      rootRuntime.element = panelElement.value;
      rootRuntime.placement = placement.value;
      rootRuntime.position = rootPosition.value;
      rootRuntime.anchor = () =>
        contextAnchor.value ?? (props.anchor as (() => Element | undefined) | undefined)?.();
      rootRuntime.binding.sync({
        element: rootRuntime.element,
        active: state.open === true,
        anchor: rootRuntime.anchor(),
        placement: placement.value,
        position: rootPosition.value,
        onDismiss: rootDismiss,
        handlers: rootRuntime.handlers as never,
      });

      // Submenu panels from the render-pass metadata.
      for (const [key, meta] of treePanels) {
        const runtime = runtimeFor(key, false);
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

        // Exit settlement: an exiting submenu leaves the tree once its motion
        // settles; without an element there is nothing to wait for.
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

      // Dispose runtimes whose panels the tree no longer carries (except root).
      for (const [key, runtime] of [...runtimes]) {
        if (key !== MENU_ROOT_KEY && !treePanels.has(key)) {
          disposeRuntime(runtime);
        }
      }

      // Root panel presence: motion phases feed the primitive's `setPhase`.
      const node = panelElement.value;
      if (node === null) {
        presence?.presence.stop();
        presence = null;
      } else {
        if (presence === null || presence.element !== node) {
          presence?.presence.stop();
          presence = {
            element: node,
            presence: bindLayerPresence(node, {
              isOpen: () => api.isOpen(),
              phase: (next) => api.setPhase(next),
            }),
          };
        }
        presence.presence.update();
      }

      // The point anchor dies with the menu, or when the open stops being a
      // context open (a keyboard open re-anchored to an element, say).
      const now = api.isOpen();
      if (wasOpen && !now) {
        const marker = contextAnchor.value;
        if (marker !== null && marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
          (marker as HTMLElement).remove();
        }
        contextAnchor.value = null;
      }
      wasOpen = now;
      if (now && state.contextOpen !== true && contextAnchor.value !== null) {
        const marker = contextAnchor.value;
        if (marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
          (marker as HTMLElement).remove();
        }
        contextAnchor.value = null;
      }

      // The context surface: bind once per element, write open state per commit.
      const next = (props.contextTrigger as (() => HTMLElement | null) | undefined)?.() ?? null;
      if (next !== surfaceElement.value) {
        surfaceRelease?.();
        surfaceRelease = null;
        surfaceElement.value = next;
        surfaceWritten = next === null ? null : new Map<string, string | null>();
        if (next !== null) {
          surfaceRelease = bindSurface(
            next,
            surfaceAction,
            () => pointAnchor(next.ownerDocument, contextAnchor.value as HTMLElement | null),
            surfaceWritten ?? new Map<string, string | null>(),
          );
        }
      }
      const current = surfaceElement.value;
      if (current !== null && surfaceWritten !== null) {
        writeSurface(current, surfaceWritten, {
          "data-slot": "menu-context-trigger",
          "data-state": api.isOpen() && contextAnchor.value !== null ? "open" : "closed",
        });
      }
    }

    watchPostEffect(() => {
      void handle.revision.value;
      syncPanels();
    });
    onBeforeUnmount(() => {
      surfaceRelease?.();
      surfaceRelease = null;
      presence?.presence.stop();
      presence = null;
      const marker = contextAnchor.value;
      if (marker !== null && marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        (marker as HTMLElement).remove();
      }
      contextAnchor.value = null;
      for (const runtime of [...runtimes.values()]) {
        disposeRuntime(runtime);
      }
      api.cancel();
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
        ref: (element: unknown) => {
          if (element === null || element === undefined) {
            store.items.delete(node.key);
            return;
          }
          store.items.set(node.key, element as HTMLElement);
        },
      }, children as never, { index: node.index });
    };

    const renderSubmenuPanel = (panel: PrimitiveMenuPanelNode, itemKey: string): any => {
      // Record the panel in the render-pass metadata so the post-effect syncs
      // its runtime (positioning, dismissal, exit settlement).
      treePanels.set(panel.key, { exiting: panel.exiting === true });
      return renderPart(handle as never, "submenu", {
        key: "panel:" + itemKey,
        ref: (element: unknown) => {
          if (element === null || element === undefined) {
            store.panels.delete(panel.key);
            return;
          }
          store.panels.set(panel.key, element as HTMLElement);
        },
      }, [h(Fragment, null, renderNodes(panel.children) as never)], { index: panel.index, portal: true });
    };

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
      treePanels.clear();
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
        ref: (node: unknown) => {
          panelElement.value = node instanceof HTMLElement ? node : null;
          if (node === null || node === undefined) {
            store.panels.delete(MENU_ROOT_KEY);
          } else {
            store.panels.set(MENU_ROOT_KEY, node as HTMLElement);
          }
        },
      }, children === null ? undefined : children as never, { portal: true });
    };
  },
});

/** Props for `Menu`. */
export type MenuProps = InstanceType<typeof Menu>["$props"];
