// A menubar on the headless kernel: a row of menu buttons, one tab stop.
//
// The bar itself only manages focus and reports intent. Opening a menu needs the
// overlay layer (positioning, dismissal, a focus trap, a portal), which this
// primitive does not own, so it never renders a popup: a click or Enter/Space
// on an item reports `onMenuOpen(value)` and the host renders the menu, then
// feeds the open item back through `expanded` so `aria-expanded` and
// `data-state` say so. Escape reports `onMenuClose()`.
//
// ARIA follows the WAI-ARIA menubar pattern: `role=menubar` on the row,
// `role=menuitem` with `aria-haspopup=menu` and `aria-expanded` on each button.
//
// The tab stop is the primitive's, not the engine's: the state names the item
// that owns it, each item part writes `tabindex`, and a `focusRequest` bump asks
// the adapter to move DOM focus to the item the state names. The rules are
// ./roving-core's, which match the DOM engine in `../engines/roving`.
//
// @stable

import { inputKey, preventInputDefault } from "../kernel/input";
import type { ReadingDirectionProbe } from "../kernel/input";
import { bindRovingGroup, readDirectionForKey } from "../bindings/roving-dom";
import { definePrimitive } from "../primitive";
import type { PartAddress, PrimitivePartContext } from "../primitive";
import type { AttrValue } from "../description";
import type { MenubarItem } from "./menubar-logic";
import { rovingKey, rovingTabStop } from "./roving-core";
import type { RovingItem } from "./roving-core";

export type PrimitiveMenubarOptions = {
  /** Accessible name of the bar. */
  label?: string;
  items?: readonly MenubarItem[];
  /**
   * The value of the menu the host has open, if any. The bar reports intent but
   * never owns the popup, so this is read, not written.
   */
  expanded?: string;
  /** Adapter-owned probe for the reading direction of one keyboard input. */
  directionForKey?: ReadingDirectionProbe;
  /** Reports a request to open a menu. */
  onMenuOpen?: (value: string) => void;
  /**
   * Reports Escape. Fires even when `expanded` is empty, so a host can use
   * Escape as a dismissal request without the bar guessing where focus is.
   */
  onMenuClose?: () => void;
};

export type PrimitiveMenubarState = {
  /** The item whose button carries the tab stop (empty when none can). */
  activeValue: string;
  /**
   * Bumped when a keyboard move or `focusItem` asks the adapter to move DOM
   * focus. A pointer or Tab focus does not bump it: focus is already there.
   */
  focusRequest: number;
};

export type PrimitiveMenubarApi = {
  /** Moves the tab stop and focus to an item, for host-driven shortcuts. */
  focusItem(value: string): void;
  /**
   * Records that an item received focus without asking for focus. The item's
   * own focus listener calls this, so pointer and Tab focus move the tab stop
   * the way they do in the engine.
   */
  trackFocus(value: string): void;
  /** Moves DOM focus to the item that carries the tab stop. */
  focus(): void;
  /** Reports a close request for whatever menu the host has open, as Escape does. */
  close(): void;
  /** The value that carries the tab stop right now. */
  readonly activeValue: string;
};

type MenubarContext = PrimitivePartContext<
  PrimitiveMenubarOptions,
  PrimitiveMenubarState,
  PrimitiveMenubarApi
>;

function menubarItems(options: PrimitiveMenubarOptions): readonly MenubarItem[] {
  return options.items ?? [];
}

function rovingItems(options: PrimitiveMenubarOptions): RovingItem[] {
  return menubarItems(options).map((item) => ({
    value: item.value,
    disabled: item.disabled === true,
  }));
}

/**
 * The item a part address names.
 *
 * A React list addresses by position (`index`) because it reconciles by key on
 * every render; a Solid list addresses by the item's own `value` (`scope`),
 * because its rows survive a reorder and a captured index would point at the
 * wrong item. Both are caller labels here, and neither is interpreted further.
 */
function itemAt(
  options: PrimitiveMenubarOptions,
  address: PartAddress,
): MenubarItem | undefined {
  if (address.scope !== undefined) {
    return menubarItems(options).find((item) => item.value === address.scope);
  }
  if (address.index === undefined) {
    return undefined;
  }
  return menubarItems(options)[address.index];
}

/** Whether an item is the one `expanded` names. */
function isOpen(options: PrimitiveMenubarOptions, item: MenubarItem): boolean {
  const expanded = options.expanded ?? "";
  return expanded !== "" && expanded === item.value;
}

export const menubarPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveMenubarOptions,
  PrimitiveMenubarState,
  PrimitiveMenubarApi
>({
  name: "menubar",
  defaults: {
    label: "Menubar",
    items: [],
    expanded: "",
    directionForKey: readDirectionForKey,
  },
  options: {
    label: "string",
    items: "value",
    expanded: "string",
    directionForKey: "callback",
    onMenuOpen: "callback",
    onMenuClose: "callback",
  },
  state: (options) => ({
    // No item is "chosen" the way a pagination's current page is, so the first
    // enabled one starts the tab stop.
    activeValue: rovingTabStop(rovingItems(options)),
    focusRequest: 0,
  }),
  // Items can disappear or become disabled; the tab stop follows the first
  // enabled item when the one it named is gone, exactly as the engine's
  // refresh() does.
  sync: (options, state) => {
    const next = rovingTabStop(rovingItems(options), state.activeValue);
    return next === state.activeValue ? undefined : { activeValue: next };
  },
  api: ({ get, set, options, emit }) => ({
    focusItem(value) {
      const entry = rovingItems(options()).find((item) => item.value === value);
      if (entry === undefined || entry.disabled === true) {
        return;
      }
      set({ activeValue: value, focusRequest: get().focusRequest + 1 });
    },
    trackFocus(value) {
      const entry = rovingItems(options()).find((item) => item.value === value);
      if (entry === undefined || entry.disabled === true) {
        return;
      }
      if (get().activeValue !== value) {
        set({ activeValue: value });
      }
    },
    focus() {
      if (get().activeValue === "") {
        return;
      }
      set({ focusRequest: get().focusRequest + 1 });
    },
    close() {
      emit("onMenuClose");
    },
    get activeValue() {
      return get().activeValue;
    },
  }),
  slots: (_state, options) => {
    /**
     * Reports an open request. A disabled item is rendered and announced but
     * cannot open anything, which is the component's rule too.
     */
    const open = (ctx: MenubarContext, item: MenubarItem): void => {
      if (item.disabled === true) {
        return;
      }
      ctx.emit("onMenuOpen", item.value);
    };

    /** The arrow/Home/End contract, plus the engine's always-prevent rule. */
    const move = (ctx: MenubarContext, event: unknown): void => {
      const result = rovingKey(event, rovingItems(options), ctx.api.activeValue, {
        // A menubar wraps: the APG pattern expects the ends to meet.
        orientation: "horizontal",
        loop: true,
        dir: options.directionForKey?.(event) ?? "ltr",
      });
      if (!result.handled) {
        return;
      }
      preventInputDefault(event);
      if (result.next !== undefined) {
        ctx.api.focusItem(result.next);
      }
    };

    return {
      root: {
        tag: "div",
        role: "menubar",
        attrs: (): Record<string, AttrValue> => ({
          role: "menubar",
          "data-slot": "menubar",
          "data-part": "menubar",
          "aria-label": options.label ?? "Menubar",
          "data-orientation": "horizontal",
          "data-count": menubarItems(options).length,
        }),
        bind: (el, ctx) =>
          bindRovingGroup(el, ctx, {
            selector: '[data-part="menu-trigger"]',
            targetValue: (s) => s.activeValue,
            focusRequest: (s) => s.focusRequest,
          }),
        on: (_current, _options, ctx) => ({
          keydown: (event) => {
            if (inputKey(event) !== "Escape") {
              return;
            }
            preventInputDefault(event);
            ctx.emit("onMenuClose");
          },
        }),
      },
      "menu-trigger": {
        tag: "button",
        role: "menuitem",
        when: (_current, _options, address) => itemAt(options, address) !== undefined,
        state: (_current, _options, address) => {
          const item = itemAt(options, address);
          const disabled = item?.disabled === true;
          const opened = item !== undefined && isOpen(options, item);
          return {
            value: item?.value ?? "",
            label: item?.label ?? "",
            disabled,
            open: opened,
            state: disabled ? "disabled" : opened ? "open" : "closed",
          };
        },
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const item = itemAt(options, address);
          if (item === undefined) {
            return {};
          }
          const disabled = item.disabled === true;
          const opened = isOpen(options, item);
          return {
            type: "button",
            role: "menuitem",
            "data-slot": "menu-trigger",
            "data-part": "menu-trigger",
            "aria-haspopup": "menu",
            "aria-expanded": opened ? "true" : "false",
            "aria-disabled": disabled ? "true" : undefined,
            disabled: disabled ? true : undefined,
            "data-value": item.value,
            "data-state": disabled ? "disabled" : opened ? "open" : "closed",
            "data-disabled": disabled ? "" : undefined,
            // The engine wrote -1 on every item it did not choose, disabled
            // ones included; a group whose every item is disabled has no stop.
            tabindex: !disabled && current.activeValue === item.value ? 0 : -1,
          };
        },
        on: (_current, _options, ctx, address) => {
          const item = itemAt(options, address);
          if (item === undefined) {
            return {};
          }
          return {
            click: () => open(ctx, item),
            keydown: (event) => {
              const key = inputKey(event);
              if (key === "Enter" || key === " " || key === "Spacebar") {
                // The component prevents the default on every item, then lets
                // the disabled guard refuse the open.
                preventInputDefault(event);
                open(ctx, item);
                return;
              }
              move(ctx, event);
            },
            focus: () => ctx.api.trackFocus(item.value),
          };
        },
      },
    };
  },
});
