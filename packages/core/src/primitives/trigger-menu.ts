// A trigger button that opens a menu, on the headless kernel.
//
// The primitive owns the trigger's contract: the open value the panel reports,
// the decision a press makes, the id, the disabled rule and the focus-return
// rule. The panel itself — its items, keyboard model, layers and positioning —
// is ./menu's, and the adapter hosts it as a real instance beside this one. That
// split is deliberate: the kernel has no child instances (plan W2-23), so a
// primitive that "mounted a menu" would either duplicate the menu or lie about
// owning it.
//
// Two decisions worth naming, both carried over from the view-based component:
//
// - **A disabled trigger never opens, but always closes.** A stuck panel is
//   worse than a trigger that cannot reopen, so `toggle()` only refuses the
//   opening half.
// - **Focus returns to the trigger exactly when this component asked for the
//   close** — an Escape, a chosen command — and not after an outside press,
//   because there the pointer already went somewhere else.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { inputKey, preventInputDefault } from "../kernel/input";
import { bindTriggerMenuRoot } from "../bindings/list-popup-behavior";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { createIdSequence, instanceIdFor } from "../id";
import type { Placement } from "../engines/positioning";
import type { PrimitiveMenuItem } from "./menu";
import type { Schedule } from "./tooltip";

/** What a press on the trigger asks the adapter to do. */
export type PrimitiveTriggerMenuRequest = "open" | "close";

export type PrimitiveTriggerMenuOptions = {
  /** Visible text of the button. */
  triggerLabel?: string;
  /** Commands, separators, groups and submenus, passed to the hosted menu. */
  items?: readonly PrimitiveMenuItem[];
  /** Preferred side for the panel; flips when there is no room. Reserved. */
  placement?: Placement;
  /** Accessible name of the panel; defaults to the trigger label. Reserved. */
  label?: string;
  /** The host's value. A present value makes the trigger controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  onSelect?: (id: string) => void;
  onOpenChange?: (open: boolean) => void;
  closeOnSelect?: boolean;
  hoverDelay?: number;
  schedule?: Schedule;
  /** A disabled trigger is announced and cannot be focused away, but never
   * opens the panel. */
  disabled?: boolean;
  /** The trigger button's id. Pass it for a stable id in server-rendered
   * output; generated when absent. */
  id?: string;
  /** A stable seed for the generated id, supplied by an adapter that can make
   * one that agrees across a server render and hydration. */
  idSeed?: string;
  /** The anchor element the hosted panel positions against. Reserved. */
  anchor?: () => unknown;
  /**
   * The adapter's seam: what a press asked for. The adapter calls the hosted
   * panel's api; the primitive decides, so the policy exists once.
   */
  requestToggle?: (request: PrimitiveTriggerMenuRequest) => void;
  /** Host children, reserved so a composition root does not write them onto the
   * element. The kernel renders none. */
  children?: unknown;
};

export type PrimitiveTriggerMenuState = {
  open: boolean;
  /** The id generated for this instance, used when the host supplies none. */
  autoId: string;
};

export type PrimitiveTriggerMenuApi = {
  /** Mirrors the hosted panel's open value; reports whether focus should return. */
  observeOpen(open: boolean): boolean;
  /** What is on screen right now, controlled prop first. */
  isOpen(): boolean;
  /** What a press asks for, and the request the adapter executes. */
  toggle(): "open" | "close" | "none";
  /** Records that the next close should put focus back on the trigger. */
  markReturnFocus(): void;
};

export const triggerMenuPrimitive = definePrimitive<
  PrimitiveTriggerMenuOptions,
  PrimitiveTriggerMenuState,
  PrimitiveTriggerMenuApi
>({
  name: "trigger-menu",
  defaults: {
    triggerLabel: "Menu",
    items: [],
    placement: "bottom-start",
    label: "",
    defaultOpen: false,
    closeOnSelect: true,
    hoverDelay: 120,
    disabled: false,
    id: "",
  },
  options: {
    triggerLabel: "string",
    items: "value",
    placement: "string",
    label: "string",
    open: "boolean",
    defaultOpen: "boolean",
    onSelect: "callback",
    onOpenChange: "callback",
    closeOnSelect: "boolean",
    hoverDelay: "number",
    schedule: "value",
    disabled: "boolean",
    id: "id",
    idSeed: "id",
    anchor: "callback",
    requestToggle: "callback",
    children: "value",
  },
  state: (options) => ({
    open: options.open ?? options.defaultOpen === true,
    autoId: createIdSequence(options.idSeed).next("trigger-menu"),
  }),
  api: ({ get, set, options, emit }) => {
    // Set before a close this component initiated, so focus goes back to the
    // trigger exactly then.
    let returnFocus = false;

    const isOpen = (): boolean => options().open ?? get().open;

    return {
      observeOpen(open: boolean): boolean {
        const focusTrigger = !open && returnFocus;
        returnFocus = false;
        if (get().open !== open) {
          set({ open });
        }
        return focusTrigger;
      },
      isOpen,
      toggle(): "open" | "close" | "none" {
        if (isOpen()) {
          // Closing stays allowed while disabled.
          returnFocus = false;
          emit("requestToggle", "close");
          return "close";
        }
        if (options().disabled === true) {
          return "none";
        }
        returnFocus = false;
        emit("requestToggle", "open");
        return "open";
      },
      markReturnFocus(): void {
        returnFocus = true;
      },
    };
  },
  slots: (state, options) => {
    const open = state.open;
    const disabled = options.disabled === true;
    const id = instanceIdFor(options.id, () => state.autoId);
    return {
      root: {
        tag: "div",
        state: () => ({ open, disabled, state: open ? "open" : "closed" }),
        attrs: (): Record<string, AttrValue> => ({
          "data-trigger-menu": "",
          "data-state": open ? "open" : "closed",
        }),
        bind: (el, ctx) => bindTriggerMenuRoot(el, ctx),
      },
      trigger: {
        tag: "button",
        state: () => ({ open, disabled, state: open ? "open" : "closed" }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          id,
          "aria-haspopup": "menu",
          "aria-expanded": open ? "true" : "false",
          // A disabled trigger stays focusable and announced (the kit's
          // convention for disabled controls), so aria-disabled is the state,
          // not the native attribute.
          "aria-disabled": disabled ? "true" : undefined,
          "data-disabled": disabled ? "" : undefined,
          "data-state": open ? "open" : "closed",
        }),
        on: (_current, _options, ctx) => ({
          click: (event) => {
            preventInputDefault(event);
            ctx.api.toggle();
          },
          keydown: (event) => {
            const key = inputKey(event);
            if (key !== "Enter" && key !== " " && key !== "Spacebar") {
              return;
            }
            // A real button would turn the key into a second click; the
            // contract is the same in jsdom and in a browser.
            preventInputDefault(event);
            ctx.api.toggle();
          },
        }),
      },
      // The element the view-based component appended the hosted panel into.
      // The panel is portalled, so this stays an empty marker, but the hook is
      // part of the markup contract.
      "menu-host": {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({ "data-menu-host": "" }),
      },
    };
  },
});
