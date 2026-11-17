// A menubar: a horizontal row of menu buttons, one tab stop, arrows move.
//
// The bar itself only manages focus and reports intent. Opening a menu needs the
// overlay layer (positioning, dismissal, focus trap, a portal), which is a
// separate batch, so this component never renders a popup: a click or Enter on
// an item reports onMenuOpen(value) and the host renders the menu, then feeds the
// open item back through `expanded` so aria-expanded and data-state are true.
// Escape reports onMenuClose() for the host to close whatever it opened.
//
// ARIA follows the WAI-ARIA menubar pattern: role=menubar on the row,
// role=menuitem with aria-haspopup=menu and aria-expanded on each button, and a
// roving tabindex from the shared engine.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { createRovingFocus } from "../engines/roving";
import type { RovingFocus } from "../engines/roving";

/** One menu in the bar. */
export interface MenubarItem {
  /** Reported through onMenuOpen; also the stable key. */
  readonly value: string;
  /** Visible text of the menu button. */
  readonly label: string;
  readonly disabled?: boolean;
}

export const menubar = defineComponent({
  name: "menubar",
  props: {
    /** Accessible name of the bar. */
    label: prop.text("Menubar"),
    items: prop.list<MenubarItem>([]),
    /**
     * The value of the menu the host has open, if any. The bar reports intent
     * but never owns the popup, so this is read, not written.
     */
    expanded: prop.text(""),
    /** Reports a request to open a menu. */
    onMenuOpen: prop.fn<(value: string) => void>(),
    /** Reports Escape. Fires even when `expanded` is empty, so a host can use
     * Escape as a dismissal request without the bar guessing where focus is. */
    onMenuClose: prop.fn<() => void>(),
  },
  setup({ props }) {
    let root: HTMLElement | undefined;
    let engine: RovingFocus | undefined;

    const stopEngine = (): void => {
      engine?.destroy();
      engine = undefined;
    };

    const syncEngine = (): void => {
      if (!root) {
        return;
      }
      if (!engine) {
        // A menubar wraps: the APG pattern expects the ends to meet, and a user
        // arrowing across a top-level bar should not hit an invisible wall.
        engine = createRovingFocus(root, { orientation: "horizontal", loop: true });
        return;
      }
      engine.refresh();
    };

    const openMenu = (value: string): void => {
      const p = props.peek();
      const item = p.items.find((candidate) => candidate.value === value);
      if (!item || item.disabled) {
        return;
      }
      p.onMenuOpen?.(value);
    };

    return {
      api: {
        /** Moves the tab stop and focus to an item, for host-driven shortcuts. */
        focusItem(value: string) {
          const index = props.peek().items.findIndex((item) => item.value === value);
          if (index === -1) {
            return;
          }
          engine?.focus(index);
        },
      },
      mount(element) {
        root = element;
        syncEngine();
        return () => {
          stopEngine();
          root = undefined;
        };
      },
      view() {
        const p = props();
        const item = (entry: MenubarItem) => {
          const open = p.expanded !== "" && p.expanded === entry.value;
          const disabled = entry.disabled === true;
          return {
            tag: "button",
            key: entry.value,
            attrs: {
              type: "button",
              role: "menuitem",
              "data-slot": "menu-trigger",
              "data-part": "menu-trigger",
              "aria-haspopup": "menu",
              "aria-expanded": open ? "true" : "false",
              "aria-disabled": disabled ? "true" : undefined,
              disabled: disabled ? true : undefined,
              "data-value": entry.value,
              "data-state": disabled ? "disabled" : open ? "open" : "closed",
              "data-disabled": disabled ? "" : undefined,
            },
            on: { click: () => openMenu(entry.value) },
            children: [entry.label],
          };
        };

        return {
          tag: "div",
          attrs: {
            role: "menubar",
            "data-slot": "menubar",
            "data-part": "menubar",
            "aria-label": p.label,
            "data-orientation": "horizontal",
            "data-count": p.items.length,
          },
          ref: (element) => {
            if (element instanceof HTMLElement) {
              syncEngine();
            }
          },
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent)) {
                return;
              }
              if (event.key === "Escape") {
                event.preventDefault();
                props.peek().onMenuClose?.();
                return;
              }
              if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") {
                return;
              }
              const target = event.target;
              const button =
                target instanceof Element ? target.closest("button[data-value]") : null;
              if (!(button instanceof HTMLElement) || !root?.contains(button)) {
                return;
              }
              event.preventDefault();
              openMenu(button.dataset.value ?? "");
            },
          },
          children: p.items.map(item),
        };
      },
    };
  },
});
