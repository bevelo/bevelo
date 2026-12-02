// <ui-context-menu> — strict custom element: a right click (or the
// context-menu key) on the light-DOM children opens a menu at the pointer,
// where the primitive places a zero-size anchor. The menu itself is a
// nested <ui-menu> the element drives with `items`, and its `ui-select` and
// `ui-open-change` are reported from this element.
//
// @experimental — the distribution's shape may change in any minor release.

import { contextMenuPrimitive } from "@bevelo/core/primitives/context-menu";
import type { PrimitiveContextMenuApi } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import "./menu";

interface MenuHost extends HTMLElement {
  api?: { open(reason?: unknown): void; close(): void; isOpen(): boolean };
}

const detachers = new WeakMap<HTMLElement, () => void>();

export const UiContextMenuElement = defineStrictElement(contextMenuPrimitive, {
  tag: "ui-context-menu",
  events: {
    onOpenChange: "ui-open-change",
    onSelect: "ui-select",
  },
  compose: ({ part, slot }) => [
    part("root", [...slot, part("anchor"), part("host"), { tag: "ui-menu", key: "menu", attrs: {}, children: [] }]),
  ],
  afterRender: (host, instance) => {
    const api = instance.api as PrimitiveContextMenuApi;
    const menu = host.querySelector<MenuHost>("ui-menu");
    if (menu === null) return;
    if (!detachers.has(host)) {
      detachers.set(
        host,
        api.attach({
          open: (reason) => menu.api?.open(reason),
          close: () => menu.api?.close(),
          isOpen: () => menu.api?.isOpen() ?? false,
        }),
      );
    }
    const options = instance.options() as Record<string, unknown> & {
      onOpenChange?: (open: boolean) => void;
      onSelect?: (id: string) => void;
    };
    Object.assign(menu, {
      items: options.items,
      label: options.label,
      placement: options.placement,
      closeOnSelect: options.closeOnSelect,
      hoverDelay: options.hoverDelay,
      schedule: options.schedule,
      anchor: () => host.querySelector("[data-part='anchor']") ?? host,
      onOpenChange: (open: boolean) => {
        api.setOpen(open);
        options.onOpenChange?.(open);
      },
      onSelect: (id: string) => options.onSelect?.(id),
    });
  },
  bind: (host, instance) => {
    const onContextMenu = (event: MouseEvent): void => {
      event.preventDefault();
      (instance.api as PrimitiveContextMenuApi).openAt(event.clientX, event.clientY);
    };
    host.addEventListener("contextmenu", onContextMenu);
    return () => {
      host.removeEventListener("contextmenu", onContextMenu);
      detachers.get(host)?.();
      detachers.delete(host);
    };
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "ui-context-menu": InstanceType<typeof UiContextMenuElement>;
  }
}
