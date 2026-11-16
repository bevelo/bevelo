// A context menu: the menu, opened at a point the host names.
//
// The gestures are not here. Right-click, long press and Shift+F10 already belong
// to menu's contextTrigger, which marks a host's area; this component serves the
// case that path cannot: the point came from somewhere no DOM area owns it (a
// canvas, a row handler, a keyboard command, a shell's native menu callback).
//
// What it adds to menu is an anchor — a zero-sized fixed element at the point,
// which menu positions against like any trigger. Flip, shift, layers, Escape
// ownership and focus restoration stay the popups foundation's. The rejected
// alternative was a second popup implementation that takes coordinates, which is
// the foundation with its tests deleted.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { defineComponent, prop } from "../component";
import { PLACEMENTS } from "../engines/positioning";
import type { Child } from "../render";
import { menu } from "./menu";
import type { MenuItem } from "./menu";
import type { Schedule } from "./tooltip";

type MenuInstance = ReturnType<typeof menu>;

export const contextMenu = defineComponent({
  name: "context-menu",
  props: {
    /** Where the panel opens, in viewport pixels. */
    x: prop.number(0),
    y: prop.number(0),
    items: prop.list<MenuItem>([]),
    /** The panel's accessible name. */
    label: prop.text(""),
    placement: prop.choice(PLACEMENTS, "bottom-start"),
    open: prop.data<boolean>(),
    defaultOpen: prop.boolean(false),
    onOpenChange: prop.fn<(open: boolean) => void>(),
    onSelect: prop.fn<(id: string) => void>(),
    closeOnSelect: prop.boolean(true),
    hoverDelay: prop.number(120),
    schedule: prop.fn<Schedule>(),
  },
  setup({ props, scope, signal }) {
    const point = signal({ x: props.peek().x, y: props.peek().y });
    let anchor: HTMLElement | undefined;
    let host: HTMLElement | undefined;
    let child: MenuInstance | undefined;

    const anchorRef = (element: Element | null): void => {
      anchor = element instanceof HTMLElement ? element : undefined;
    };
    const hostRef = (element: Element | null): void => {
      host = element instanceof HTMLElement ? element : undefined;
    };

    const syncChild = (): void => {
      if (host === undefined) {
        return;
      }
      const p = props.peek();
      const next = {
        anchor: () => anchor,
        items: p.items,
        placement: p.placement,
        label: p.label,
        closeOnSelect: p.closeOnSelect,
        hoverDelay: p.hoverDelay,
        schedule: p.schedule,
        open: p.open,
        defaultOpen: p.defaultOpen,
        onSelect: (id: string) => props.peek().onSelect?.(id),
        onOpenChange: (open: boolean) => props.peek().onOpenChange?.(open),
      };
      if (child === undefined) {
        child = menu(next);
        host.append(child.element);
        return;
      }
      child.update(next);
    };

    // The prop point moves the anchor when the host drives it, and api.openAt
    // moves it when the host names the point in a gesture handler; both land in
    // the same signal, so there is one answer to "where is this menu".
    scope.effect(() => {
      const p = props();
      point.set({ x: p.x, y: p.y });
    });
    scope.effect(() => {
      props();
      syncChild();
    });

    return {
      api: {
        openAt(x: number, y: number): void {
          point.set({ x, y });
          child?.api.open();
        },
        close(): void {
          child?.api.close();
        },
        isOpen(): boolean {
          return child?.api.isOpen() ?? false;
        },
        point(): { x: number; y: number } {
          return point.peek();
        },
      },
      view() {
        const p = props();
        const position = point();
        return {
          tag: "div",
          attrs: { "data-slot": "context-menu", style: "display: contents" },
          children: [
            {
              tag: "span",
              attrs: {
                "data-slot": "context-menu-anchor",
                "data-part": "anchor",
                "aria-hidden": "true",
                // A zero-sized marker at the point: the positioner reads its rect,
                // so the panel opens where the host asked without the marker
                // taking space in any layout.
                style:
                  "position: fixed; width: 0; height: 0; left: " +
                  String(position.x) +
                  "px; top: " +
                  String(position.y) +
                  "px",
              },
              ref: anchorRef,
            },
            {
              tag: "div",
              attrs: {
                "data-slot": "context-menu-host",
                "data-placement": p.placement,
                style: "display: contents",
              },
              ref: hostRef,
              children: [] as Child[],
            },
          ],
        };
      },
      mount() {
        syncChild();
        return () => {
          child?.dispose();
          child = undefined;
          anchor = undefined;
          host = undefined;
        };
      },
    };
  },
});
