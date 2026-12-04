// <bevelo-trigger-menu> — strict custom element: a menu button that opens a
// nested <bevelo-menu> anchored to it and returns focus to it on close. The
// element drives the menu with `items`; the menu's `bevelo-select` and
// `bevelo-open-change` are reported from this element.
//
// @stable — follows semver.

import { triggerMenuPrimitive } from "@bevelo/core/primitives/trigger-menu";
import { defineStrictElement } from "../strict/element";
import "./menu";

interface MenuHost extends HTMLElement {
  api?: { open(): void; close(): void; isOpen(): boolean };
}

interface TriggerMenuApi {
  observeOpen(next: boolean): boolean;
  markReturnFocus(): void;
}

/** What the element's `api` carries beyond the primitive's: the controller the other adapters' `TriggerMenu` has. */
export interface TriggerMenuElementApi {
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  focus(): void;
  /** A no-op here: the button has no field; `<bevelo-inline-trigger-menu>` inserts. */
  insert(text: string): void;
}

export const UiTriggerMenuElement = defineStrictElement(triggerMenuPrimitive, {
  tag: "bevelo-trigger-menu",
  events: {
    onSelect: "bevelo-select",
    onOpenChange: "bevelo-open-change",
  },
  compose: ({ part, options }) => {
    const label = typeof options.triggerLabel === "string" ? options.triggerLabel : "";
    return [part("root", [part("trigger", [label]), part("menu-host"), { tag: "bevelo-menu", key: "menu", attrs: {}, children: [] }])];
  },
  afterRender: (host, instance) => {
    const menu = host.querySelector<MenuHost>("bevelo-menu");
    const trigger = host.querySelector<HTMLElement>("[data-part='trigger']") ?? host.querySelector("button");
    if (menu === null) return;
    const api = instance.api as TriggerMenuApi;
    const options = instance.options() as Record<string, unknown> & {
      onSelect?: (id: string) => void;
      onOpenChange?: (open: boolean, details?: unknown) => void;
    };
    const label = typeof options.label === "string" && options.label !== "" ? options.label : options.triggerLabel;
    Object.assign(menu, {
      items: options.items,
      label,
      placement: options.placement,
      closeOnSelect: options.closeOnSelect,
      hoverDelay: options.hoverDelay,
      schedule: options.schedule,
      anchor: () => trigger ?? undefined,
      onSelect: (id: string) => {
        api.markReturnFocus();
        options.onSelect?.(id);
      },
      onOpenChange: (open: boolean, details?: unknown) => {
        const focus = api.observeOpen(open);
        options.onOpenChange?.(open, details);
        if (!open && focus) trigger?.focus();
      },
    });
  },
  // The controller the other adapters' `TriggerMenu` carries: the primitive
  // decides what a press means, while opening and closing is the nested menu's.
  extendApi: (base, host): TriggerMenuElementApi => {
    const menu = (): MenuHost["api"] => host.querySelector<MenuHost>("bevelo-menu")?.api;
    return {
      ...(base as object),
      open: () => menu()?.open(),
      close: () => menu()?.close(),
      toggle: () => {
        if (menu()?.isOpen() === true) menu()?.close();
        else menu()?.open();
      },
      isOpen: () => menu()?.isOpen() ?? false,
      focus: () =>
        (host.querySelector<HTMLElement>("[data-part='trigger']") ?? host.querySelector<HTMLElement>("button"))?.focus(),
      insert: () => {},
    };
  },
  bind: (host) => {
    (host as unknown as { requestToggle: (request: string) => void }).requestToggle = (request) => {
      const menu = host.querySelector<MenuHost>("bevelo-menu");
      if (request === "open") menu?.api?.open();
      else menu?.api?.close();
    };
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-trigger-menu": InstanceType<typeof UiTriggerMenuElement>;
  }
}
