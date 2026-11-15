// A navigation menu: a bar of section triggers, each opening a page-level panel.
//
// It is a menu bar with panels, not a mobile drawer. There is no hamburger, no
// full-screen overlay and no "everything collapses below 768px": a host that
// wants a drawer ships a drawer, because a disclosure turned into a modal sheet
// by a media query is where most broken navigation lives. What this owns is the
// APG menubar contract around a region panel:
//
//   nav[aria-label] > ul[role=menubar] > li > button[aria-expanded][aria-controls]
//                                              + div[role=region][id]
//
// Decisions worth naming:
//
// - One panel may be open at a time, and it is a region, not a menu: its content
//   is page content (links, a grid of destinations), so it is labelled by the
//   trigger and read as a landmark rather than as a list of commands. That is
//   also why opening it does not trap focus: the bar still works and Tab leaves
//   the panel into the page.
// - The bar is one roving tab stop from the shared engine, so arrows move
//   between sections, Home/End jump and exactly one button is tabbable. The
//   panel is a layer through bindDismissals: Escape closes it wherever focus is
//   and returns focus to its trigger, and an outside press closes it.
// - All panels exist in the DOM, hidden while closed. aria-controls has to name
//   an element that exists, and a stable panel node means the position binding
//   and its aria-labelledby do not have to be rebuilt on every open. Content is
//   only rendered while open, so closed panels hold nothing focusable.
// - Hover opens a panel through the injected schedule prop, like tooltip and
//   hover-card, so a host (or a test) owns the clock. A pointer open does not
//   move focus; a keyboard open does, into the panel's first tabbable element.
// - Orientation: horizontal bars open on Down and move on Left/Right; vertical
//   ones move on Up/Down and open on Right. The open key follows the axis that
//   points into the panel.

import { defineComponent, prop } from "../component";
import { instanceIdFor, lazyInstanceId } from "../id";
import { PLACEMENTS, positionElement } from "../engines/positioning";
import type { Placement, PositionBinding } from "../engines/positioning";
import { createRovingFocus } from "../engines/roving";
import type { RovingFocus, RovingOrientation } from "../engines/roving";
import { bindDismissals, focusFirst } from "../platform";
import type { Child, Description } from "../render";
import { scheduleWithTimeout } from "./tooltip";
import type { Schedule, ScheduleHandle } from "./tooltip";

/** One section of the bar. */
export interface NavigationMenuItem {
  /** Reported through onOpenChange; also the stable key. */
  readonly id: string;
  /** Visible text of the trigger and accessible name of its panel. */
  readonly label: string;
  /** Content of the panel; rendered only while the panel is open. */
  readonly content?: readonly Child[];
}

/** Panels open below their trigger, never above it. */
const PANEL_PLACEMENT: Placement = "bottom-start";

const ITEM_SELECTOR = '[role="menuitem"]';

export const navigationMenu = defineComponent({
  name: "navigation-menu",
  props: {
    /** The sections of the bar, in order. */
    items: prop.list<NavigationMenuItem>([]),
    /** Which axis the bar lies on; also which arrow pair moves. */
    orientation: prop.choice(["horizontal", "vertical"], "horizontal"),
    /** Accessible name of the navigation landmark. */
    label: prop.text("Navigation"),
    /** The host's value. A present value makes the panel controlled. */
    openId: prop.data<string>(),
    /** Reported whenever the open section changes; undefined for closed. */
    onOpenChange: prop.fn<(id: string | undefined) => void>(),
    /** How long a hover waits before a panel opens, in milliseconds. */
    hoverDelay: prop.number(120),
    /** The clock hover intent runs on. Defaults to setTimeout. */
    schedule: prop.fn<Schedule>(),
    /** Id prefix for the bar's buttons and panels. Pass it for a stable id in
     * server-rendered output; generated when absent. */
    id: prop.text(""),
  },
  setup({ props, scope, signal }) {
    // Lazy, so a host id consumes no counter value.
    const autoId = lazyInstanceId("navigation-menu");
    const base = (): string => instanceIdFor(props.peek().id, autoId);
    // The uncontrolled value. A controlled "openId" prop wins in isOpen().
    const internal = signal<string | undefined>(undefined);

    let nav: HTMLElement | undefined;
    let bar: HTMLUListElement | undefined;
    let engine: RovingFocus | undefined;
    let engineOrientation: RovingOrientation | undefined;
    let releaseDismissals: (() => void) | undefined;
    let binding: PositionBinding | undefined;
    let bindingAnchor: Element | undefined;
    const panels = new Map<string, HTMLElement>();
    const buttons = new Map<string, HTMLButtonElement>();

    let pendingTimer: ScheduleHandle | undefined;
    let pendingId: string | undefined;
    let pendingFocus: string | undefined;
    let pendingRestore: string | undefined;

    const isOpen = (): string | undefined => {
      const p = props.peek();
      return p.openId ?? internal();
    };

    const buttonId = (id: string): string => base() + "-" + id;
    const panelId = (id: string): string => base() + "-" + id + "-panel";

    const cancelPendingOpen = (): void => {
      pendingTimer?.cancel();
      pendingTimer = undefined;
      pendingId = undefined;
    };

    const focusButton = (id: string | undefined): void => {
      if (id === undefined) {
        return;
      }
      buttons.get(id)?.focus();
    };

    /** The one place the value changes: uncontrolled state, the report, and
     * focus are all decided here so a controlled host sees the same event
     * stream as an uncontrolled one. */
    const setOpen = (next: string | undefined, focus: boolean): void => {
      const p = props.peek();
      const current = isOpen();
      if (current === next) {
        return;
      }
      cancelPendingOpen();
      if (p.openId === undefined) {
        internal.set(next);
      }
      p.onOpenChange?.(next);
      if (next === undefined) {
        if (focus) {
          pendingRestore = current;
        }
        return;
      }
      if (focus) {
        pendingFocus = next;
      }
    };

    const closePanel = (focus: boolean): void => {
      setOpen(undefined, focus);
    };

    const togglePanel = (id: string, focus: boolean): void => {
      if (isOpen() === id) {
        closePanel(focus);
        return;
      }
      setOpen(id, focus);
    };

    const scheduleOpen = (id: string): void => {
      const p = props.peek();
      const delay = Math.max(0, p.hoverDelay);
      cancelPendingOpen();
      if (delay === 0) {
        setOpen(id, false);
        return;
      }
      const schedule = p.schedule ?? scheduleWithTimeout;
      pendingId = id;
      pendingTimer = schedule(() => {
        pendingTimer = undefined;
        pendingId = undefined;
        setOpen(id, false);
      }, delay);
    };

    // ---------------------------------------------------------------------
    // Reconciliation: the engine, the layer and the position binding follow
    // what the view rendered, not the other way round.
    // ---------------------------------------------------------------------
    const stopEngine = (): void => {
      engine?.destroy();
      engine = undefined;
      engineOrientation = undefined;
    };

    const syncEngine = (): void => {
      if (!bar) {
        return;
      }
      const orientation = props.peek().orientation;
      if (engine && engineOrientation !== orientation) {
        stopEngine();
      }
      if (!engine) {
        engine = createRovingFocus(bar, {
          itemSelector: ITEM_SELECTOR,
          orientation,
          loop: true,
        });
        engineOrientation = orientation;
        return;
      }
      engine.refresh();
    };

    const releasePanel = (): void => {
      releaseDismissals?.();
      releaseDismissals = undefined;
      binding?.destroy();
      binding = undefined;
      bindingAnchor = undefined;
    };

    const dismissPanel = (reason: "escape-key" | "outside-press", event: Event): boolean => {
      if (reason === "escape-key") {
        closePanel(true);
        return true;
      }
      // A press inside the bar belongs to the bar: the trigger's own click
      // toggles it, and closing here would make that click reopen the panel.
      if (event.target instanceof Node && nav?.contains(event.target)) {
        return false;
      }
      closePanel(false);
      return true;
    };

    const syncOpenPanel = (): void => {
      const open = isOpen();
      const panel = open === undefined ? undefined : panels.get(open);
      const anchor = open === undefined ? undefined : buttons.get(open);
      if (!panel || !anchor) {
        releasePanel();
        return;
      }
      if (!releaseDismissals) {
        releaseDismissals = bindDismissals(panel, dismissPanel);
      }
      if (binding && bindingAnchor === anchor) {
        binding.update();
        return;
      }
      binding?.destroy();
      binding = positionElement(anchor, panel, { placement: PANEL_PLACEMENT });
      bindingAnchor = anchor;
    };

    const reconcile = (): void => {
      // Read both so a controlled value and an uncontrolled one both schedule
      // this effect, not only the view.
      props();
      const open = isOpen();
      syncEngine();
      syncOpenPanel();

      if (pendingFocus !== undefined) {
        const panel = panels.get(pendingFocus);
        const id = pendingFocus;
        pendingFocus = undefined;
        if (panel && open === id) {
          focusFirst(panel, { fallback: panel });
        }
      }
      if (pendingRestore !== undefined) {
        const id = pendingRestore;
        pendingRestore = undefined;
        if (open !== id) {
          focusButton(id);
        }
      }
    };

    const prepareFloating = (element: HTMLElement): void => {
      element.style.position = "fixed";
      element.style.left = "0";
      element.style.top = "0";
    };

    // ---------------------------------------------------------------------
    // The view.
    // ---------------------------------------------------------------------
    const renderPanel = (item: NavigationMenuItem, open: boolean): Description => ({
      tag: "div",
      key: "panel:" + item.id,
      portal: true,
      attrs: {
        role: "region",
        "data-slot": "navigation-menu-content",
        id: panelId(item.id),
        "aria-labelledby": buttonId(item.id),
        "data-state": open ? "open" : "closed",
        "data-menu-panel": item.id,
        tabindex: -1,
        hidden: open ? undefined : true,
      },
      ref: (element) => {
        if (element instanceof HTMLElement) {
          prepareFloating(element);
          panels.set(item.id, element);
          return;
        }
        panels.delete(item.id);
      },
      children: open ? [...(item.content ?? [])] : [],
    });

    const renderItem = (item: NavigationMenuItem, openId: string | undefined): Description => {
      const open = openId === item.id;
      return {
        tag: "li",
        key: "item:" + item.id,
        attrs: { role: "none" },
        children: [
          {
            tag: "button",
            key: "button:" + item.id,
            attrs: {
              type: "button",
              role: "menuitem",
              "data-slot": "navigation-menu-trigger",
              id: buttonId(item.id),
              "aria-controls": panelId(item.id),
              "aria-expanded": open ? "true" : "false",
              "data-value": item.id,
              "data-state": open ? "open" : "closed",
            },
            ref: (element) => {
              if (element instanceof HTMLButtonElement) {
                buttons.set(item.id, element);
                return;
              }
              buttons.delete(item.id);
            },
            on: {
              click: (event) => {
                event.preventDefault();
                togglePanel(item.id, false);
              },
              pointerenter: () => {
                scheduleOpen(item.id);
              },
              pointerleave: () => {
                if (pendingId === item.id) {
                  cancelPendingOpen();
                }
              },
              keydown: (event) => {
                if (!(event instanceof KeyboardEvent) || event.defaultPrevented) {
                  return;
                }
                const p = props.peek();
                const openKey = p.orientation === "vertical" ? "ArrowRight" : "ArrowDown";
                if (
                  event.key !== openKey &&
                  event.key !== "Enter" &&
                  event.key !== " " &&
                  event.key !== "Spacebar"
                ) {
                  return;
                }
                event.preventDefault();
                setOpen(item.id, true);
              },
            },
            children: [item.label],
          },
          renderPanel(item, open),
        ],
      };
    };

    return {
      api: {
        /** Opens a section's panel by id, focusing it when asked. */
        open(id: string, options: { focus?: boolean } = {}): void {
          setOpen(id, options.focus === true);
        },
        /** Closes the open panel. */
        close(options: { focus?: boolean } = {}): void {
          closePanel(options.focus === true);
        },
        /** The open section's id, or undefined. */
        openId(): string | undefined {
          return isOpen();
        },
        /** Moves the roving tab stop and focus to a section. */
        focusItem(id: string): void {
          const items = props.peek().items;
          const index = items.findIndex((item) => item.id === id);
          if (index === -1) {
            return;
          }
          engine?.focus(index);
        },
      },
      view() {
        const p = props();
        const openId = p.openId ?? internal();
        const attrs: Record<string, string | number | boolean | undefined> = {
          "aria-label": p.label,
          "data-orientation": p.orientation,
          "data-state": openId === undefined ? "closed" : "open",
        };
        return {
          tag: "nav",
          attrs: { ...attrs, "data-slot": "navigation-menu" },
          children: [
            {
              tag: "ul",
              attrs: {
                role: "menubar",
                "data-slot": "navigation-menu-list",
                "aria-orientation": p.orientation,
                "data-orientation": p.orientation,
              },
              children: p.items.map((item) => renderItem(item, openId)),
            },
          ],
        };
      },
      mount(element) {
        nav = element;
        bar = element.querySelector("ul") ?? undefined;
        syncEngine();
        syncOpenPanel();
        scope.effect(() => {
          reconcile();
        });
        return () => {
          cancelPendingOpen();
          releasePanel();
          stopEngine();
          // Panels live in the shared layer root, not under this element, so
          // removing the navigation would otherwise leave them attached.
          for (const panel of panels.values()) {
            panel.remove();
          }
          panels.clear();
          buttons.clear();
          nav = undefined;
          bar = undefined;
        };
      },
    };
  },
});