// A navigation menu on the headless kernel: a bar of section triggers, each
// opening a page-level panel, with no element of its own.
//
// `pattern` picks which APG contract the state and the attributes follow.
// `menubar`, the default, is one roving tab stop over menu items:
//
//   nav[aria-label]
//     > ul[role=menubar] > li[data-part=item] > button[role=menuitem]
//                                              [aria-expanded][aria-controls][tabindex]
//     > div[data-part=indicator]
//     > div[data-part=viewport] > div[role=region][hidden until open]
//
// `disclosure` is a plain list of buttons and links: no menubar or menuitem
// role, no roving stop (every row is tabbable), arrows clamp at the ends, and a
// trigger names its region only while that region is open.
//
// What the primitive owns:
//
// - **One open section at a time, and its report.** `openId` is controlled when
//   the host supplies it; the kernel's controlled latch keeps a local write out
//   and `onOpenChange` still fires, so a controlled host sees the same event
//   stream as an uncontrolled one. A value that names no section leaves the
//   viewport and the indicator closed.
// - **Hover intent.** A pointer open runs through the injected `schedule`
//   function (the frozen overlay clock from ./tooltip), so a host can share one
//   clock across overlays and a test can move time without waiting. Leaving the
//   trigger before the delay elapses cancels it; a switch cancels the previous
//   pending open.
// - **The tab stops.** A menubar has exactly one tabbable trigger, its roving
//   stop; a disclosure bar makes every row tabbable. Arrows move by the
//   bar's axis, Home/End jump, and the open key is the one pointing into the
//   panel (Down for a horizontal bar, Right for a vertical one) plus Enter and
//   Space. The adapter owns focus; the primitive records which element to focus
//   through `focusToken`/`focusTarget`, and a keyboard open asks the adapter to
//   move focus into the panel.
// - **The keyboard map.** Opening with a key focuses the panel; Escape closes and
//   returns focus to the trigger (`dismiss("escape")`); an outside press closes
//   without moving focus (`dismiss("outside")`).
// - **The markup contract.** root, list, one item and trigger per section, one
//   panel per section (present but hidden while closed, so a reference to it
//   resolves), the shared viewport and the indicator under the open trigger.
//
// What it does not own, because the kernel has no element: moving
// DOM focus, the portal, the position binding, the viewport and indicator
// measurements and the ResizeObserver. The adapters do those on the nodes they
// render, and report nothing back: every attribute above is a function of the
// primitive's state.
//
// @stable

import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import {
  bindNavigationIndicator,
  bindNavigationItem,
  bindNavigationPanel,
  bindNavigationRoot,
  bindNavigationTrigger,
  bindNavigationViewport,
} from "../bindings/navigation-menu";
import { readDirectionForKey } from "../bindings/roving-dom";
import { inputDefaultPrevented, inputKeyStroke, preventInputDefault } from "../kernel/input";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { delayOf, resolveSchedule } from "./tooltip-logic";
import type { Schedule, ScheduleHandle } from "./tooltip-logic";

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
export type PrimitiveNavigationMenuDismissReason = "escape" | "outside" | "focus-out";

/**
 * Which pattern the bar follows.
 *
 * `menubar` gives the list and its triggers the menu roles and keeps one
 * roving tab stop. `disclosure` leaves the list a plain list of buttons and
 * links that Tab reaches one by one, and the arrows stop at the ends.
 */
export type PrimitiveNavigationMenuPattern = "menubar" | "disclosure";

/** The reason a press on a trigger reports, by pattern. */
const PRESS_REASON: Record<PrimitiveNavigationMenuPattern, string> = {
  menubar: "item-press",
  disclosure: "trigger-press",
};

/**
 * Longest a pointer waits before a panel that is already open gives way to the
 * trigger it has moved on to. A switch is quicker than the first open, so the
 * bar follows the pointer along the bar without waiting out the open delay.
 */
const SWITCH_DELAY = 100;

export type PrimitiveNavigationMenuOptions = {
  /** The sections of the bar, in order. */
  items?: readonly NavigationMenuItem[];
  /** Which axis the bar lies on; also which arrow pair moves. */
  orientation?: PrimitiveNavigationMenuOrientation;
  /** Which pattern the bar follows: the menu roles, or a plain list of disclosures. */
  pattern?: PrimitiveNavigationMenuPattern;
  /** Accessible name of the navigation landmark. */
  label?: string;
  /** The section open before the bar owns the value. */
  defaultOpenId?: string;
  /**
   * The host's value. A present value makes the panel controlled, and `null`
   * is a controlled bar with nothing open.
   */
  openId?: string | null;
  /** Reported whenever the open section changes; undefined for closed.
   * `details.reason` names the cause and `details.cancel()` keeps the current
   * open when the bar owns it. */
  onOpenChange?: (id: string | undefined, details: ChangeDetails<string>) => void;
  /** How long a hover waits before a panel opens, in milliseconds. */
  hoverDelay?: number;
  /** How long the pointer has to be away before the open panel closes, in milliseconds. */
  closeDelay?: number;
  /** Whether resting the pointer on a trigger opens its panel. */
  openOnHover?: boolean;
  /** Whether pressing a link inside a panel closes the bar. */
  closeOnSelect?: boolean;
  /** Whether the indicator follows the item under the pointer. */
  indicatorFollowHover?: boolean;
  /**
   * Whether this bar sits inside another one's panel. A nested bar is no
   * landmark of its own, so its root drops the navigation role and its name.
   */
  nested?: boolean;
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
  openId: string | null | undefined;
  /** The trigger that holds the bar's single tab stop. */
  tabStop: string | undefined;
  /** Bumped whenever a gesture asks the adapter to move focus. */
  focusToken: number;
  focusTarget: string | undefined;
  focusKind: PrimitiveNavigationMenuFocusKind;
  /** The id this instance's ids are built from when the host gave none. */
  autoId: string;
  /** Whether the host has sent an `openId`; from then on an absent one means closed. */
  hostControlled: boolean;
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
  /**
   * A press on a trigger. It toggles the section, except on the trigger of a
   * panel the pointer itself opened: a press there confirms what the pointer
   * already did instead of undoing it.
   */
  pressTrigger(id: string, event?: unknown): void;
  /** Schedules a pointer open after `hoverDelay`, or after the switch delay while another panel is open. */
  hover(id: string): void;
  /** Cancels a pending pointer open for this section, and schedules the close. */
  leave(id: string): void;
  /** The pointer reached the open panel: nothing pending applies any more. */
  enterSurface(): void;
  /** The pointer left the open panel: the close is scheduled. */
  leaveSurface(): void;
  /** A press on a link inside a panel; closes the bar when `closeOnSelect`. */
  selectLink(event?: unknown): void;
  /** Find in page matched a closed panel's content. */
  found(id: string): void;
  /** Keeps the pointer from reopening the panel it is still resting on. */
  suppressPointer(): void;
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

/** The open value in effect: the host's, or the uncontrolled copy. An empty id and `null` are closed. */
function openOf(
  state: PrimitiveNavigationMenuState,
  options: PrimitiveNavigationMenuOptions,
): string | undefined {
  const host = options.openId;
  // The kernel mirrors a controlled value into state, so once the host has
  // controlled the bar its absent value is a close, not a fall back to that copy.
  const id = host !== undefined ? host : state.hostControlled ? undefined : state.openId;
  return id === "" || id === null ? undefined : id;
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

export const navigationMenuPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveNavigationMenuOptions,
  PrimitiveNavigationMenuState,
  PrimitiveNavigationMenuApi
>({
  name: "navigation-menu",
  defaults: {
    items: [],
    orientation: "horizontal",
    pattern: "menubar",
    label: "Navigation",
    hoverDelay: 120,
    closeDelay: 0,
    openOnHover: true,
    closeOnSelect: true,
    id: "",
  },
  options: {
    items: "value",
    orientation: "string",
    pattern: "string",
    label: "string",
    defaultOpenId: "string",
    openId: "value",
    onOpenChange: "callback",
    hoverDelay: "number",
    closeDelay: "number",
    openOnHover: "boolean",
    closeOnSelect: "boolean",
    indicatorFollowHover: "boolean",
    nested: "boolean",
    schedule: "value",
    id: "string",
    idSeed: "value",
    position: "value",
  },
  controlled: ["openId"],
  state: (options) => ({
    // The uncontrolled copy, seeded from `defaultOpenId`. A host's `openId` is
    // never seeded here: the latch keeps the copy unwritten while the host
    // controls, so a copied value would stay open after the host sent
    // `undefined` to close.
    openId: options.defaultOpenId,
    tabStop: itemsOf(options)[0]?.id,
    focusToken: 0,
    focusTarget: undefined,
    focusKind: "trigger",
    autoId:
      options.id !== undefined && options.id !== "" ? "" : generateId("navigation-menu", options.idSeed),
    hostControlled: options.openId !== undefined,
  }),
  sync: (options, state) =>
    options.openId !== undefined && !state.hostControlled ? { hostControlled: true } : undefined,
  api: ({ get, set, options, emit }) => {
    const open = (): string | undefined => openOf(get(), options());

    // The pointer's intent, as one pending job at a time: the bar is either
    // waiting to open a section, waiting to close the open one, or waiting for
    // nothing. Every pointer event replaces the pending job, so the two can
    // never both be live and the last gesture always wins. The generation
    // counter is the belt to the clock's braces: a host clock that runs a
    // cancelled job anyway must not act on a gesture the pointer has undone.
    let timer: ScheduleHandle | undefined;
    let pending: { readonly kind: "open"; readonly id: string } | { readonly kind: "close" } | undefined;
    let generation = 0;
    // Set by the open the pointer itself caused, so a press on that trigger
    // confirms the panel instead of toggling it shut.
    let openedByPointer = false;
    // Set by Escape, so the pointer still resting on the trigger does not
    // reopen what the keyboard just closed. Cleared when it leaves.
    let suppressed = false;

    const cancelPending = (): void => {
      generation += 1;
      timer?.cancel();
      timer = undefined;
      pending = undefined;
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
      openedByPointer = next !== undefined && reason === "trigger-hover";
      emit("onOpenChange", next, details);
      // A controlled bar reports and nothing else; its open comes from props.
      if (get().hostControlled || options().openId !== undefined || details.canceled) {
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

    /** Runs a pointer job after its delay, or at once when there is none. */
    const schedulePointer = (
      job: { readonly kind: "open"; readonly id: string } | { readonly kind: "close" },
      delay: number,
      run: () => void,
    ): void => {
      cancelPending();
      if (delay === 0) {
        run();
        return;
      }
      pending = job;
      const mine = ++generation;
      timer = resolveSchedule(options().schedule)(() => {
        if (mine !== generation) {
          return;
        }
        timer = undefined;
        pending = undefined;
        run();
      }, delay);
    };

    const scheduleOpen = (id: string): void => {
      const p = options();
      if (p.openOnHover === false || suppressed) {
        return;
      }
      if (open() === id) {
        cancelPending();
        return;
      }
      const wait = delayOf(p.hoverDelay);
      // A panel already open gives way sooner than the first one opens, so the
      // bar follows the pointer along the bar instead of waiting out the delay.
      const delay = open() === undefined ? wait : Math.min(wait, SWITCH_DELAY);
      schedulePointer({ kind: "open", id }, delay, () => setOpen(id, false, "trigger-hover"));
    };

    const scheduleClose = (): void => {
      const p = options();
      if (p.openOnHover === false || open() === undefined) {
        return;
      }
      schedulePointer({ kind: "close" }, delayOf(p.closeDelay), () =>
        setOpen(undefined, false, "pointer-leave"),
      );
    };

    const handleTriggerKey = (id: string, event: unknown): void => {
      const stroke = inputKeyStroke(event);
      if (stroke === undefined || inputDefaultPrevented(event)) {
        return;
      }
      const p = options();
      const orientation = p.orientation ?? "horizontal";
      const disclosure = p.pattern === "disclosure";
      const key = stroke.key;
      const openKey = orientation === "vertical" ? "ArrowRight" : "ArrowDown";
      // An item that is a destination of its own has no panel to disclose, so
      // the keys that open one are the page's to handle.
      const discloses = itemsOf(p).find((item) => item.id === id)?.kind !== "link";
      if (discloses && (key === "Enter" || key === " " || key === "Spacebar")) {
        preventInputDefault(event);
        suppressed = false;
        // A disclosure's press leaves focus on the trigger; a menubar's press
        // moves into the panel, as the menu pattern does.
        if (disclosure) {
          if (open() === id) setOpen(undefined, false, PRESS_REASON.disclosure, event);
          else setOpen(id, false, PRESS_REASON.disclosure, event);
        } else {
          setOpen(id, true, PRESS_REASON.menubar, event);
        }
        return;
      }
      if (discloses && key === openKey) {
        preventInputDefault(event);
        suppressed = false;
        if (disclosure && open() === id) {
          // Already open: the key only moves focus into the panel.
          set({ focusToken: get().focusToken + 1, focusTarget: id, focusKind: "panel" });
          return;
        }
        setOpen(id, true, disclosure ? PRESS_REASON.disclosure : PRESS_REASON.menubar, event);
        return;
      }
      const ids = itemsOf(p).map((item) => item.id);
      const position = ids.indexOf(id);
      if (position === -1) {
        return;
      }
      const last = ids.length - 1;
      // The arrows stop at the ends of a disclosure bar and wrap round a menubar.
      const step = (to: number): number => (disclosure ? Math.min(Math.max(to, 0), last) : (to + ids.length) % ids.length);
      const horizontal = orientation === "horizontal";
      const rtl = horizontal && readDirectionForKey(event) === "rtl";
      const nextKey = horizontal ? (rtl ? "ArrowLeft" : "ArrowRight") : "ArrowDown";
      const previousKey = horizontal ? (rtl ? "ArrowRight" : "ArrowLeft") : "ArrowUp";
      let target: number | undefined;
      if (key === "Home") {
        target = 0;
      } else if (key === "End") {
        target = last;
      } else if (key === nextKey) {
        target = step(position + 1);
      } else if (key === previousKey) {
        target = step(position - 1);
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

    const toggleAt = (id: string, event?: unknown): void => {
      const reason = PRESS_REASON[options().pattern ?? "menubar"] ?? "item-press";
      setOpen(open() === id ? undefined : id, false, reason, event);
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
      toggle: toggleAt,
      pressTrigger(id, event?) {
        cancelPending();
        suppressed = false;
        // A press on the trigger of a panel the pointer opened confirms it.
        if (open() === id && openedByPointer) {
          openedByPointer = false;
          return;
        }
        toggleAt(id, event);
      },
      hover(id) {
        scheduleOpen(id);
      },
      leave(id) {
        suppressed = false;
        if (pending?.kind === "open" && pending.id === id) {
          cancelPending();
        }
        scheduleClose();
      },
      enterSurface() {
        cancelPending();
      },
      leaveSurface() {
        scheduleClose();
      },
      selectLink(event?) {
        if (options().closeOnSelect === false) {
          return;
        }
        setOpen(undefined, false, "link-press", event);
      },
      found(id) {
        setOpen(id, false, "find-in-page");
      },
      suppressPointer() {
        suppressed = true;
        cancelPending();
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
        if (reason === "escape") {
          suppressed = true;
        }
        cancelPending();
        setOpen(
          undefined,
          reason === "escape",
          reason === "escape" ? "escape-key" : reason === "focus-out" ? "focus-out" : "outside-press",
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
    const disclosure = (options.pattern ?? "menubar") === "disclosure";
    const nested = options.nested === true;

    const itemAt = (index: number | undefined): NavigationMenuItem | undefined =>
      index === undefined ? undefined : items[index];

    return {
      root: {
        tag: nested ? "div" : "nav",
        state: () => ({
          openId,
          orientation,
          open: openId !== undefined,
          nested,
        }),
        attrs: (): Record<string, AttrValue> => ({
          "aria-label": nested ? undefined : options.label ?? "Navigation",
          "data-nested": nested ? "" : undefined,
          "data-orientation": orientation,
          "data-state": openId === undefined ? "closed" : "open",
          "data-open": openId === undefined ? undefined : "",
          "data-slot": "navigation-menu",
        }),
        bind: bindNavigationRoot,
      },
      list: {
        tag: "ul",
        ...(disclosure ? {} : { role: "menubar" }),
        state: () => ({ orientation, openId }),
        attrs: (): Record<string, AttrValue> => ({
          // A disclosure bar is a plain list of buttons and links, so it keeps
          // the list role its element already has.
          role: disclosure ? undefined : "menubar",
          "data-slot": "navigation-menu-list",
          "aria-orientation": disclosure ? undefined : orientation,
          "data-orientation": orientation,
        }),
      },
      item: {
        tag: "li",
        ...(disclosure ? {} : { role: "none" }),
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
            role: disclosure ? undefined : "none",
            "data-part": "item",
            "data-slot": "navigation-menu-item",
            // The row's own id, not the trigger's `data-value`: one selector
            // per thing, so `[data-value]` still names a trigger alone.
            "data-item-value": item?.id,
            "data-state": open ? "open" : "closed",
            "data-open": open ? "" : undefined,
          };
        },
        bind: bindNavigationItem,
      },
      trigger: {
        tag: "button",
        ...(disclosure ? {} : { role: "menuitem" }),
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
            role: disclosure ? undefined : "menuitem",
            "data-slot": "navigation-menu-trigger",
            id: buttonId(item.id),
            // A disclosure button names the region only while that region is
            // there to reach; a menubar item names its panel throughout.
            "aria-controls": disclosure && !open ? undefined : panelId(item.id),
            "aria-expanded": open ? "true" : "false",
            "data-value": item.id,
            "data-state": open ? "open" : "closed",
            "data-closed": open ? undefined : "",
            "data-open": open ? "" : undefined,
            // A menubar has exactly one tabbable trigger, its roving stop; Tab
            // reaches every trigger of a disclosure bar in turn.
            tabindex: disclosure ? undefined : item.id === tabStop ? "0" : "-1",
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
              ctx.api.pressTrigger(item.id, event);
            },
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
            "data-closed": open ? undefined : "",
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
  agent: {
    actions: {
      open: { args: { id: "string" } },
      close: {},
      toggle: { args: { id: "string" } },
    },
  },
});
