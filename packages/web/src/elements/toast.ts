// <bevelo-toast> — strict custom element: the region portals into the layer root,
// per-item enter/exit watchers run in afterRender against the keyed nodes —
// patching preserves them, so a toast's transition is never restarted by a
// sibling arriving.
//
// @stable — follows semver.

import { toastPrimitive, toastStatusGlyph } from "@bevelo/core/primitives/toast";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import type { Toaster, ToasterItem } from "@bevelo/core/primitives/toast";

/** What `renderItem` receives next to the message. */
export interface ToastItemControls {
  /** Closes the toast, exactly like its close button. */
  dismiss(): void;
  /**
   * Runs the message's `onAction`, then dismisses it. While a returned promise
   * runs the rendered node carries `data-pending`; a throw keeps the message
   * and marks the node `data-error`.
   */
  action(): Promise<void>;
}

/** Renders one toaster message in place of the built-in title, footer and close button. */
export type ToastItemRenderer = (item: ToasterItem, controls: ToastItemControls) => Node;

/** The properties a toaster adds to `<bevelo-toast>`. */
export interface ToastToasterProperties {
  /** A store from `createToaster`; the element renders its messages and routes dismiss and action back to it. */
  toaster: Toaster | undefined;
  /** With a toaster, renders each message's content; called once per message. */
  renderItem: ToastItemRenderer | undefined;
}

type ToastHost = HTMLElement & Partial<ToastToasterProperties> & { messages?: unknown };

const rendered = new WeakMap<HTMLElement, Map<string, Node>>();

/** The host's own node for a message, created once per id. */
function customItem(
  host: HTMLElement,
  instance: { readonly api: { dismiss(id: string): void } },
): ((id: string) => Node | undefined) | undefined {
  const { toaster, renderItem } = host as ToastHost;
  if (toaster === undefined || renderItem === undefined) return undefined;
  let nodes = rendered.get(host);
  if (nodes === undefined) {
    nodes = new Map();
    rendered.set(host, nodes);
  }
  const live = new Set(toaster.items().map((entry) => entry.id));
  for (const id of nodes.keys()) if (!live.has(id)) nodes.delete(id);
  const cache = nodes;
  return (id) => {
    const known = cache.get(id);
    if (known !== undefined) return known;
    const entry = toaster.items().find((candidate) => candidate.id === id);
    if (entry === undefined) return undefined;
    let node: Node | undefined;
    const mark = (name: string, on: boolean): void => {
      if (node instanceof Element) node.toggleAttribute(name, on);
    };
    node = renderItem(entry, {
      dismiss: () => instance.api.dismiss(id),
      async action() {
        const run = entry.action?.onAction;
        if (run === undefined) return;
        mark("data-error", false);
        try {
          const result = run();
          if (result instanceof Promise) {
            mark("data-pending", true);
            await result;
            mark("data-pending", false);
          }
          toaster.dismiss(id, "action");
        } catch {
          mark("data-pending", false);
          mark("data-error", true);
        }
      },
    });
    cache.set(id, node);
    return node;
  };
}

const subscriptions = new WeakMap<HTMLElement, () => void>();

/** Feeds a toaster's messages to the element and routes its dismiss and action reports back. */
function attachToaster(host: ToastHost, toaster: Toaster | undefined): void {
  subscriptions.get(host)?.();
  subscriptions.delete(host);
  if (toaster === undefined) return;
  const sync = (): void => {
    host.messages = toaster.messages();
  };
  const onDismiss = (event: Event): void => toaster.dismiss(String((event as CustomEvent).detail), "close-press");
  const onAction = (event: Event): void => toaster.action(String((event as CustomEvent).detail));
  const stop = toaster.subscribe(sync);
  host.addEventListener("bevelo-dismiss", onDismiss);
  host.addEventListener("bevelo-action", onAction);
  subscriptions.set(host, () => {
    stop();
    host.removeEventListener("bevelo-dismiss", onDismiss);
    host.removeEventListener("bevelo-action", onAction);
  });
  sync();
}

function portalled(child: Child): Child {
  if (child !== null && typeof child === "object") {
    (child as { portal?: boolean }).portal = true;
  }
  return child;
}

interface ToastItem {
  id: string;
  phase?: string;
  status?: string;
  message: { title: string; description?: string; action?: { label: string } };
}

export const UiToastElement = defineStrictElement(toastPrimitive, {
  tag: "bevelo-toast",
  bindings: {
    label: "text",
    dismissLabel: "text",
    position: "text",
  },
  events: {
    onDismiss: "bevelo-dismiss",
    onAction: "bevelo-action",
  },
  properties: ["renderItem"],
  compose: ({ part, instance, host }) => {
    const custom = host === undefined ? undefined : customItem(host, instance);
    // The item list is the root part's computed state, not instance state:
    // messages are an option, and the primitive derives open/closing rows from it.
    const rootState = (instance.part("root") as { state?: { items?: readonly ToastItem[] } } | undefined)?.state;
    const items = (rootState?.items ?? []) as readonly ToastItem[];
    const rendered = items.map((item, index) => {
      const own = custom?.(item.id);
      if (own !== undefined) return part("toast", [own], { key: item.id }, { index });
      const address = { index };
      const glyph = toastStatusGlyph((item.status ?? "info") as never) as unknown as string;
      const icon = part("icon", [glyph], {}, address);
      const title = part("title", [icon, item.message.title], {}, address);
      const description = part("description", item.message.description === undefined ? [] : [item.message.description], {}, address);
      const ringFill = part("timer-ring-fill", [], {
        cx: "8", cy: "8", r: "7", fill: "none", stroke: "currentColor",
        "stroke-width": "2", "stroke-linecap": "round", "path-length": "100",
      }, address);
      const svg = {
        tag: "svg",
        key: `${item.id}-svg`,
        attrs: { viewBox: "0 0 16 16", width: "16", height: "16", focusable: "false" },
        children: [
          {
            tag: "circle",
            key: `${item.id}-ringbase`,
            attrs: {
              cx: "8", cy: "8", r: "7", fill: "none", stroke: "currentColor",
              "stroke-width": "2", opacity: "0.25",
            },
            children: [],
          },
          ringFill,
        ] as unknown as Child[],
      } as unknown as Child;
      const ring = part("timer-ring", [svg], {}, address);
      const action = part("action", item.message.action?.label === undefined ? [] : [item.message.action.label], {}, address);
      const actions = part("actions", [ring, action], {}, address);
      const progress = part("progress", [part("progress-fill", [], {}, address)], {}, address);
      const footer = part("footer", [actions, progress], {}, address);
      const close = part("close", ["×"], {}, address);
      return part("toast", [title, description, footer, close], { key: item.id }, address);
    });
    return [portalled(part("root", rendered))];
  },
});

const toasters = new WeakMap<HTMLElement, Toaster>();
Object.defineProperty(UiToastElement.prototype, "toaster", {
  configurable: true,
  get(this: HTMLElement): Toaster | undefined {
    return toasters.get(this);
  },
  set(this: ToastHost, value: Toaster | undefined): void {
    if (value === undefined) toasters.delete(this);
    else toasters.set(this, value);
    attachToaster(this, value);
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-toast": InstanceType<typeof UiToastElement> & ToastToasterProperties;
  }
}
