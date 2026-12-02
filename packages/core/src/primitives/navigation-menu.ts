// A navigation menu on the headless kernel: a bar of section triggers, each
// opening a page-level panel, with no element of its own.
//
// The APG menubar contract is the state and the attributes:
//
//   nav[aria-label]
//     > ul[role=menubar] > li[data-part=item] > button[role=menuitem]
//                                              [aria-expanded][aria-controls][tabindex]
//     > div[data-part=indicator]
//     > div[data-part=viewport] > div[role=region][hidden until open]
//
// What the primitive owns:
//
// - **One open section at a time, and its report.** `openId` is controlled when
//   the host supplies it; the kernel's controlled latch keeps a local write out
//   and `onOpenChange` still fires, so a controlled host sees the same event
//   stream as an uncontrolled one. A value that names no section leaves the
//   viewport and the indicator closed, exactly as the view-based component did.
// - **Hover intent.** A pointer open runs through the injected `schedule`
//   function (the frozen overlay clock from ./tooltip), so a host can share one
//   clock across overlays and a test can move time without waiting. Leaving the
//   trigger before the delay elapses cancels it; a switch cancels the previous
//   pending open.
// - **The roving tab stop.** Exactly one trigger is tabbable. Arrows move by the
//   bar's axis, Home/End jump, and the open key is the one pointing into the
//   panel (Down for a horizontal bar, Right for a vertical one) plus Enter and
//   Space. The adapter owns focus; the primitive records which element to focus
//   through `focusToken`/`focusTarget`, and a keyboard open asks the adapter to
//   move focus into the panel.
// - **The keyboard map.** Opening with a key focuses the panel; Escape closes and
//   returns focus to the trigger (`dismiss("escape")`); an outside press closes
//   without moving focus (`dismiss("outside")`).
// - **The markup contract.** root, list, one item and trigger per section, one
//   panel per section (present but hidden while closed, so aria-controls always
//   resolves), the shared viewport and the indicator under the open trigger.
//
// What it does not own, because the kernel has no element (plan W1-11): moving
// DOM focus, the portal, the position binding, the viewport and indicator
// measurements and the ResizeObserver. The adapters do those on the nodes they
// render, and report nothing back: every attribute above is a function of the
// primitive's state.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import {
  bindNavigationIndicator,
  bindNavigationPanel,
  bindNavigationRoot,
  bindNavigationTrigger,
  bindNavigationViewport,
} from "../bindings/navigation-menu";
import { inputDefaultPrevented, inputKeyStroke, preventInputDefault } from "../kernel/input";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { delayOf, resolveSchedule } from "./tooltip";
import type { Schedule, ScheduleHandle } from "./tooltip";

export type {
  NavigationMenuItem,
} from "./navigation-menu-logic";
import type { NavigationMenuItem } from "./navigation-menu-logic";

/** Which axis the bar lies on; also which arrow pair moves. */
export type PrimitiveNavigationMenuOrientation = "horizontal" | "vertical";

/** The element a focus request names.
 *
 * `restore` is the close path: focus returns to the trigger only if the panel
 * actually closed, which is what a controlled host that declines the close
 * leaves undone. */
export type PrimitiveNavigationMenuFocusKind = "trigger" | "panel" | "restore";

/** Why a panel was dismissed. */
export type PrimitiveNavigationMenuDismissReason = "escape" | "outside";

export type PrimitiveNavigationMenuOptions = {
  /** The sections of the bar, in order. */
  items?: readonly NavigationMenuItem[];
  /** Which axis the bar lies on; also which arrow pair moves. */
  orientation?: PrimitiveNavigationMenuOrientation;
  /** Accessible name of the navigation landmark. */
  label?: string;
  /** The host's value. A present value makes the panel controlled. */
  openId?: string;
  /** Reported whenever the open section changes; undefined for closed.
   * `details.reason` names the cause and `details.cancel()` keeps the current
   * open when the bar owns it. */
  onOpenChange?: (id: string | undefined, details: ChangeDetails<string>) => void;
  /** How long a hover waits before a panel opens, in milliseconds. */
  hoverDelay?: number;
  /** The clock hover intent runs on. Defaults to setTimeout. */
  schedule?: Schedule;
  /** Id prefix for the bar's buttons and panels. */
  id?: string;
  /** Host positioning, reserved for the slot bindings: the viewport's placement
   * and measurements. Opaque to the primitive itself. */
  position?: unknown;
  /**
   * A stable seed for the generated id, supplied by an adapter that can make one
   * that agrees across a server render and hydration. Never written to the DOM.
   */
  idSeed?: string;
};

export type PrimitiveNavigationMenuState = {
  /** The uncontrolled open section; the host's `openId` wins when supplied. */
  openId: string | undefined;
  /** The trigger that holds the bar's single tab stop. */
  tabStop: string | undefined;
  /** Bumped whenever a gesture asks the adapter to move focus. */
  focusToken: number;
  focusTarget: string | undefined;
  focusKind: PrimitiveNavigationMenuFocusKind;
  /** The id this instance's ids are built from when the host gave none. */
  autoId: string;
};

/** Extra report fields a caller can attach to an open or close. */
export type PrimitiveNavigationMenuChangeOptions = {
  readonly focus?: boolean | undefined;
  readonly reason?: string | undefined;
  readonly event?: unknown;
};

export type PrimitiveNavigationMenuApi = {
  /** Opens a section's panel by id, focusing it when asked. */
  open(id: string, options?: PrimitiveNavigationMenuChangeOptions): void;
  /** Closes the open panel. */
  close(options?: PrimitiveNavigationMenuChangeOptions): void;
  /** The open section's id, or undefined. */
  openId(): string | undefined;
  /** The section whose panel the viewport actually shows: an id that names no
   * section has nothing to show. */
  visibleOpenId(): string | undefined;
  /** Moves the bar's tab stop and focus to a section. */
  focusItem(id: string): void;
  /** Opens a closed section or closes the open one, without focus. */
  toggle(id: string, event?: unknown): void;
  /** Schedules a pointer open after `hoverDelay`. */
  hover(id: string): void;
  /** Cancels a pending pointer open for this section. */
  leave(id: string): void;
  /** The keyboard contract of a trigger. */
  pressKey(id: string, event: unknown): void;
  /** Records that a trigger took focus, which moves the tab stop to it. */
  focusTrigger(id: string): void;
  /** Closes on a layer dismissal: Escape restores focus, an outside press does not. */
  dismiss(reason: PrimitiveNavigationMenuDismissReason, event?: unknown): void;
  /** Calls off a pending hover open. The adapter calls this when it unmounts. */
  cancel(): void;
  /** The tab stop in effect, for an adapter that has to read it. */
  tabStop(): string | undefined;
  isOpen(): boolean;
  buttonId(id: string): string;
  panelId(id: string): string;
};


function baseOf(
  state: PrimitiveNavigationMenuState,
  options: PrimitiveNavigationMenuOptions,
): string {
  const host = options.id;
  return host !== undefined && host !== "" ? host : state.autoId;
}

function itemsOf(options: PrimitiveNavigationMenuOptions): readonly NavigationMenuItem[] {
  return options.items ?? [];
}

/** The open value in effect: the host's, or the uncontrolled copy. An empty id is closed. */
function openOf(
  state: PrimitiveNavigationMenuState,
  options: PrimitiveNavigationMenuOptions,
): string | undefined {
  const id = options.openId ?? state.openId;
  return id === "" ? undefined : id;
}

/** The open section the viewport can actually show. */
function visibleOpenOf(
  state: PrimitiveNavigationMenuState,
  options: PrimitiveNavigationMenuOptions,
): string | undefined {
  const open = openOf(state, options);
  return open !== undefined && itemsOf(options).some((item) => item.id === open)
    ? open
    : undefined;
}

/** The trigger that holds the tab stop: the recorded one, or the first section. */
function tabStopOf(
  state: PrimitiveNavigationMenuState,
  options: PrimitiveNavigationMenuOptions,
): string | undefined {
  const items = itemsOf(options);
  const recorded = state.tabStop;
  if (recorded !== undefined && items.some((item) => item.id === recorded)) {
    return recorded;
  }
  return items[0]?.id;
}

export const navigationMenuPrimitive = definePrimitive<
  PrimitiveNavigationMenuOptions,
  PrimitiveNavigationMenuState,
  PrimitiveNavigationMenuApi
>({
  name: "navigation-menu",
  defaults: {
    items: [],
    orientation: "horizontal",
    label: "Navigation",
    hoverDelay: 120,
    id: "",
  },
  options: {
    items: "value",
    orientation: "string",
    label: "string",
    openId: "string",
    onOpenChange: "callback",
    hoverDelay: "number",
    schedule: "value",
    id: "string",
    idSeed: "value",
    position: "value",
  },
  controlled: ["openId"],
  state: (options) => ({
    // The uncontrolled copy. A host's `openId` is never copied here: the latch
    // keeps the copy unwritten while the host controls, so a copied value would
    // stay open after the host sent `undefined` to close.
    openId: undefined,
    tabStop: itemsOf(options)[0]?.id,
    focusToken: 0,
    focusTarget: undefined,
    focusKind: "trigger",
    autoId:
      options.id !== undefined && options.id !== "" ? "" : generateId("navigation-menu", options.idSeed),
  }),
  api: ({ get, set, options, emit }) => {
    const open = (): string | undefined => openOf(get(), options());
    // Controlled from the first `openId` the host sends; `undefined` afterwards
    // means closed, not uncontrolled.
    let controlled = options().openId !== undefined;

    // One pending hover open at a time. A second trigger replaces the first, and
    // leaving the one that scheduled it calls it off. The generation counter is
    // the belt to the clock's braces: a host clock that runs a cancelled job
    // anyway must not open a panel the pointer has already left.
    let timer: ScheduleHandle | undefined;
    let pendingId: string | undefined;
    let generation = 0;

    const cancelPending = (): void => {
      generation += 1;
      timer?.cancel();
      timer = undefined;
      pendingId = undefined;
    };

    /** The one place the value changes: state, the report and the focus request
     * are all decided here, so a controlled host sees the same event stream. */
    const setOpen = (
      next: string | undefined,
      focus: boolean,
      reason: string,
      event?: unknown,
    ): void => {
      const current = open();
      if (current === next) {
        return;
      }
      const details = createDetails({ reason, ...(event === undefined ? {} : { event }) });
      emit("onOpenChange", next, details);
      // A controlled bar reports and nothing else; its open comes from props.
      if (options().openId !== undefined) controlled = true;
      if (controlled || details.canceled) {
        return;
      }
      cancelPending();
      const focusFields: Partial<PrimitiveNavigationMenuState> = focus
        ? next === undefined
          ? current === undefined
            ? {}
            : {
                focusToken: get().focusToken + 1,
                focusTarget: current,
                focusKind: "restore",
              }
          : {
              focusToken: get().focusToken + 1,
              focusTarget: next,
              focusKind: "panel",
            }
        : {};
      set({ openId: next, ...focusFields });
    };

    const scheduleOpen = (id: string): void => {
      const p = options();
      cancelPending();
      const delay = delayOf(p.hoverDelay);
      if (delay === 0) {
        setOpen(id, false, "trigger-hover");
        return;
      }
      pendingId = id;
      const mine = ++generation;
      timer = resolveSchedule(p.schedule)(() => {
        if (mine !== generation) {
          return;
        }
        timer = undefined;
        pendingId = undefined;
        setOpen(id, false, "trigger-hover");
      }, delay);
    };

    const handleTriggerKey = (id: string, event: unknown): void => {
      const stroke = inputKeyStroke(event);
      if (stroke === undefined || inputDefaultPrevented(event)) {
        return;
      }
      const p = options();
      const orientation = p.orientation ?? "horizontal";
      const key = stroke.key;
      const openKey = orientation === "vertical" ? "ArrowRight" : "ArrowDown";
      if (key === openKey || key === "Enter" || key === " " || key === "Spacebar") {
        preventInputDefault(event);
        setOpen(id, true, "item-press", event);
        return;
      }
      const ids = itemsOf(p).map((item) => item.id);
      const position = ids.indexOf(id);
      if (position === -1) {
        return;
      }
      let target: number | undefined;
      if (key === "Home") {
        target = 0;
      } else if (key === "End") {
        target = ids.length - 1;
      } else if (orientation === "horizontal" && key === "ArrowRight") {
        target = (position + 1) % ids.length;
      } else if (orientation === "horizontal" && key === "ArrowLeft") {
        target = (position - 1 + ids.length) % ids.length;
      } else if (orientation === "vertical" && key === "ArrowDown") {
        target = (position + 1) % ids.length;
      } else if (orientation === "vertical" && key === "ArrowUp") {
        target = (position - 1 + ids.length) % ids.length;
      }
      if (target === undefined) {
        return;
      }
      const next = ids[target];
      if (next === undefined) {
        return;
      }
      preventInputDefault(event);
      set({
        tabStop: next,
        focusToken: get().focusToken + 1,
        focusTarget: next,
        focusKind: "trigger",
      });
    };

    return {
      open(id, changeOptions = {}) {
        setOpen(
          id,
          changeOptions.focus === true,
          changeOptions.reason ?? "imperative",
          changeOptions.event,
        );
      },
      close(changeOptions = {}) {
        setOpen(
          undefined,
          changeOptions.focus === true,
          changeOptions.reason ?? "imperative",
          changeOptions.event,
        );
      },
      openId() {
        return open();
      },
      visibleOpenId() {
        return visibleOpenOf(get(), options());
      },
      focusItem(id) {
        if (!itemsOf(options()).some((item) => item.id === id)) {
          return;
        }
        set({
          tabStop: id,
          focusToken: get().focusToken + 1,
          focusTarget: id,
          focusKind: "trigger",
        });
      },
      toggle(id, event?) {
        if (open() === id) {
          setOpen(undefined, false, "item-press", event);
          return;
        }
        setOpen(id, false, "item-press", event);
      },
      hover(id) {
        scheduleOpen(id);
      },
      leave(id) {
        if (pendingId === id) {
          cancelPending();
        }
      },
      pressKey(id, event) {
        handleTriggerKey(id, event);
      },
      focusTrigger(id) {
        if (get().tabStop !== id) {
          set({ tabStop: id });
        }
      },
      dismiss(reason, event?) {
        setOpen(
          undefined,
          reason === "escape",
          reason === "escape" ? "escape-key" : "outside-press",
          event,
        );
      },
      cancel: cancelPending,
      tabStop() {
        return tabStopOf(get(), options());
      },
      isOpen() {
        return open() !== undefined;
      },
      buttonId(id) {
        return baseOf(get(), options()) + "-" + id;
      },
      panelId(id) {
        return baseOf(get(), options()) + "-" + id + "-panel";
      },
    };
  },
  slots: (state, options): Record<
    string,
    SlotDefinition<
      PrimitiveNavigationMenuOptions,
      PrimitiveNavigationMenuState,
      PrimitiveNavigationMenuApi
    >
  > => {
    const items = itemsOf(options);
    const openId = openOf(state, options);
    const visibleOpen = visibleOpenOf(state, options);
    const orientation = options.orientation ?? "horizontal";
    const base = baseOf(state, options);
    const buttonId = (id: string): string => base + "-" + id;
    const panelId = (id: string): string => base + "-" + id + "-panel";
    const tabStop = tabStopOf(state, options);

    const itemAt = (index: number | undefined): NavigationMenuItem | undefined =>
      index === undefined ? undefined : items[index];

    return {
      root: {
        tag: "nav",
        state: () => ({
          openId,
          orientation,
          open: openId !== undefined,
        }),
        attrs: (): Record<string, AttrValue> => ({
          "aria-label": options.label ?? "Navigation",
          "data-orientation": orientation,
          "data-state": openId === undefined ? "closed" : "open",
          "data-open": openId === undefined ? undefined : "",
          "data-slot": "navigation-menu",
        }),
        bind: bindNavigationRoot,
      },
      list: {
        tag: "ul",
        role: "menubar",
        state: () => ({ orientation, openId }),
        attrs: (): Record<string, AttrValue> => ({
          role: "menubar",
          "data-slot": "navigation-menu-list",
          "aria-orientation": orientation,
          "data-orientation": orientation,
        }),
      },
      item: {
        tag: "li",
        role: "none",
        when: (_current, _options, address) => itemAt(address.index) !== undefined,
        state: (_current, _options, address) => {
          const item = itemAt(address.index);
          return {
            id: item?.id,
            open: item !== undefined && item.id === openId,
          };
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const item = itemAt(address.index);
          const open = item !== undefined && item.id === openId;
          return {
            role: "none",
            "data-part": "item",
            "data-slot": "navigation-menu-item",
            "data-state": open ? "open" : "closed",
            "data-open": open ? "" : undefined,
          };
        },
      },
      trigger: {
        tag: "button",
        role: "menuitem",
        when: (_current, _options, address) => itemAt(address.index) !== undefined,
        state: (_current, _options, address) => {
          const item = itemAt(address.index);
          return {
            id: item?.id,
            label: item?.label ?? "",
            open: item !== undefined && item.id === openId,
            tabStop: item !== undefined && item.id === tabStop,
          };
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const item = itemAt(address.index);
          if (item === undefined) {
            return {};
          }
          const open = item.id === openId;
          return {
            type: "button",
            role: "menuitem",
            "data-slot": "navigation-menu-trigger",
            id: buttonId(item.id),
            "aria-controls": panelId(item.id),
            "aria-expanded": open ? "true" : "false",
            "data-value": item.id,
            "data-state": open ? "open" : "closed",
            "data-open": open ? "" : undefined,
            // Exactly one trigger is tabbable, which is the bar's roving stop.
            tabindex: item.id === tabStop ? "0" : "-1",
          };
        },
        bind: bindNavigationTrigger,
        on: (_current, _options, ctx, address) => {
          const item = itemAt(address.index);
          if (item === undefined) {
            return {};
          }
          return {
            click: (event) => {
              preventInputDefault(event);
              ctx.api.toggle(item.id);
            },
            pointerenter: () => ctx.api.hover(item.id),
            pointerleave: () => ctx.api.leave(item.id),
            keydown: (event) => {
              ctx.api.pressKey(item.id, event);
            },
            focus: () => ctx.api.focusTrigger(item.id),
          };
        },
      },
      panel: {
        tag: "div",
        role: "region",
        when: (_current, _options, address) => itemAt(address.index) !== undefined,
        state: (_current, _options, address) => {
          const item = itemAt(address.index);
          return {
            id: item?.id,
            open: item !== undefined && item.id === openId,
            content: item?.content,
          };
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const item = itemAt(address.index);
          if (item === undefined) {
            return {};
          }
          const open = item.id === openId;
          return {
            role: "region",
            "data-slot": "navigation-menu-content",
            id: panelId(item.id),
            "aria-labelledby": buttonId(item.id),
            "data-state": open ? "open" : "closed",
            "data-open": open ? "" : undefined,
            "data-menu-panel": item.id,
            tabindex: -1,
            // Every panel exists so aria-controls resolves; content is only
            // rendered while open, so a closed panel holds nothing focusable.
            hidden: open ? undefined : true,
          };
        },
        bind: bindNavigationPanel,
      },
      viewport: {
        tag: "div",
        state: () => ({ open: visibleOpen !== undefined, orientation }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "viewport",
          "data-slot": "navigation-menu-viewport",
          "data-orientation": orientation,
          "data-state": visibleOpen === undefined ? "closed" : "open",
          "data-open": visibleOpen === undefined ? undefined : "",
          // Closed means out of the way; the open panel is the only content the
          // adapter renders inside it.
          hidden: visibleOpen === undefined ? true : undefined,
        }),
        bind: bindNavigationViewport,
      },
      indicator: {
        tag: "div",
        state: () => ({ open: visibleOpen !== undefined, orientation }),
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-part": "indicator",
          "data-slot": "navigation-menu-indicator",
          "data-orientation": orientation,
          "data-state": visibleOpen === undefined ? "closed" : "open",
          "data-open": visibleOpen === undefined ? undefined : "",
        }),
        bind: bindNavigationIndicator,
      },
    };
  },
});
