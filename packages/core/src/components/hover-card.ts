// A hover card: a richer preview that appears next to an anchor after a hover.
//
// It sits between the other two panels this batch owns, and the differences are
// the whole design:
//
// - Versus the tooltip: it holds content (a description tree), not a sentence,
//   and it is a dialog rather than a role="tooltip", because a preview with a
//   heading, an avatar and a link needs a landmark a screen reader can announce.
//   The delays are longer for the same reason the content is richer: a card that
//   appeared in 400ms would cover the page while the pointer was only passing.
// - Versus the popover: it never manages focus. A hover card is opened by a
//   pointer that cannot press anything and closed by that pointer leaving, so
//   moving focus into it would steal the user's place in the page; nothing is
//   inert for the same reason. Its only dismissal that is not the host's is
//   Escape, which returns the page to a known state without a gesture.
//
// The host owns the anchor and its pointer/focus handlers; api.show() and
// api.hide() are the whole interaction surface, and the delays go through the
// same injected scheduler as the tooltip, imported rather than copied so a host
// implements one clock for both.
//
// A device that cannot hover gets no card at all. show() asks the platform
// foundation's input profile first, and that is false on a coarse pointer with no
// trackpad: a card the pointer opened could never be closed by that pointer
// leaving, so the honest answer on touch is "there is no hover here" rather than
// a preview that stays up.
//
// The panel is portalled, positioned by the engine and hidden while closed. Its
// children are only rendered while open: unlike the tooltip's text, they are not
// part of any accessible description, so there is nothing to keep for the closed
// state.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { PLACEMENTS, positionElement } from "../engines/positioning";
import { inputProfile, readMediaSnapshot } from "../foundation/platform";
import type { Placement, PositionBinding } from "../engines/positioning";
import {
  bindDismissals,
  bindLayerPresence,
  ENDING_STYLE_ATTRIBUTE,
  STARTING_STYLE_ATTRIBUTE,
} from "../platform";
import type { LayerPhase, LayerPresence } from "../platform";
import type { Child } from "../render";
import { scheduleWithTimeout } from "./tooltip";
import type { Schedule, ScheduleHandle } from "./tooltip";

export type HoverCardStates = "closed" | "open";

export interface HoverCardEvents {
  open: undefined;
  close: { reason: "escape-key" | "programmatic" };
  set: { open: boolean };
}

type NoContext = Record<never, never>;

export const hoverCard = defineComponent({
  name: "hover-card",
  props: {
    /** The host's value. A present value makes the card controlled. */
    open: prop.data<boolean>(),
    /** What is shown when the host does not control it. */
    defaultOpen: prop.boolean(false),
    /** How long show() waits before opening, in milliseconds. */
    openDelay: prop.number(300),
    /** How long hide() waits before closing, in milliseconds. */
    closeDelay: prop.number(150),
    /** The anchor element; read again on every reposition. */
    anchor: prop.fn<() => Element | undefined>(),
    /** Preferred side; flips when there is no room. */
    placement: prop.choice(PLACEMENTS, "bottom"),
    /** Accessible name for the card. */
    label: prop.text(""),
    /** The preview content. */
    children: prop.list<Child>([]),
    /** Reported whenever the open value changes. */
    onOpenChange: prop.fn<(open: boolean) => void>(),
    /** The clock the delays run on. Defaults to setTimeout. */
    schedule: prop.fn<Schedule>(),
  },
  setup({ props, scope, machine, signal }) {
    // The card's entry/exit phase, rendered by the view so a patch during the
    // exit keeps the attributes the stylesheet animates with.
    const phase = signal<LayerPhase>("idle");
    const m = machine<HoverCardStates, NoContext, HoverCardEvents>({
      initial: props.peek().defaultOpen ? "open" : "closed",
      create: () => ({}),
      states: {
        closed: {
          on: {
            open: {
              to: "open",
              effect: () => props.peek().onOpenChange?.(true),
            },
            set: {
              guard: (_context, event) => event.open,
              to: "open",
            },
          },
        },
        open: {
          on: {
            close: {
              to: "closed",
              effect: () => props.peek().onOpenChange?.(false),
            },
            set: {
              guard: (_context, event) => !event.open,
              to: "closed",
            },
          },
        },
      },
    });

    scope.effect(() => {
      const p = props();
      if (p.open !== undefined) {
        m.send("set", { open: p.open });
      }
    });

    const isOpen = (): boolean => {
      const machineOpen = m.state() === "open";
      const p = props();
      return p.open ?? machineOpen;
    };

    // One pending delay at a time, exactly like the tooltip: show() replaces a
    // pending close and hide() replaces a pending open.
    let timer: ScheduleHandle | undefined;

    const cancel = (): void => {
      timer?.cancel();
      timer = undefined;
    };

    const later = (run: () => void, delayMs: number): ScheduleHandle => {
      const schedule = props.peek().schedule ?? scheduleWithTimeout;
      return schedule(run, Math.max(0, delayMs));
    };

    // ---------------------------------------------------------------------
    // The DOM side: created in mount so it runs after the render effect.
    // ---------------------------------------------------------------------
    let panel: HTMLElement | undefined;
    let active = false;
    let binding: PositionBinding | undefined;
    let bindingAnchor: Element | undefined;
    let bindingPlacement: Placement | undefined;
    let releaseDismissals: (() => void) | undefined;
    let mounted = false;
    let presence: LayerPresence | undefined;

    /** Whether the input can hover; see the module header. */
    const hoverAvailable = (): boolean => {
      const view = panel?.ownerDocument.defaultView;
      return view !== null && view !== undefined && inputProfile(readMediaSnapshot(view)).hovers;
    };

    /**
     * Brings the document in line with the rendered card: runs from the panel's
     * ref after every patch, so it follows the render rather than another effect.
     */
    const sync = (): void => {
      if (!mounted || !panel) {
        return;
      }
      const open = isOpen();
      if (open && !active) {
        activate();
      } else if (!open && active) {
        deactivate();
      }
      if (active) {
        syncPosition();
      }
      presence?.update();
    };

    const syncPosition = (): void => {
      if (!panel) {
        return;
      }
      const p = props.peek();
      const anchor = active ? p.anchor?.() : undefined;
      if (!anchor) {
        binding?.destroy();
        binding = undefined;
        bindingAnchor = undefined;
        // An open card with no anchor has no placement to advertise.
        panel.removeAttribute("data-placement");
        return;
      }
      if (binding && bindingAnchor === anchor && bindingPlacement === p.placement) {
        binding.update();
        return;
      }
      binding?.destroy();
      binding = positionElement(anchor, panel, { placement: p.placement });
      bindingAnchor = anchor;
      bindingPlacement = p.placement;
    };

    const activate = (): void => {
      if (!panel || active) {
        return;
      }
      active = true;
      // Escape is the only dismissal this component owns; a press elsewhere is
      // the host's pointer handling, and focus is never taken.
      releaseDismissals = bindDismissals(panel, (reason) => {
        if (reason !== "escape-key") {
          return false;
        }
        cancel();
        m.send("close", { reason });
        return true;
      });
      syncPosition();
    };

    const deactivate = (): void => {
      if (!active) {
        return;
      }
      active = false;
      releaseDismissals?.();
      releaseDismissals = undefined;
      binding?.destroy();
      binding = undefined;
      bindingAnchor = undefined;
      bindingPlacement = undefined;
      panel?.removeAttribute("data-placement");
    };

    return {
      api: {
        /**
         * Opens after openDelay; a pending close is cancelled. Does nothing on a
         * device that cannot hover — a controlled `open` stays the host's truth.
         */
        show(): void {
          if (!hoverAvailable()) {
            return;
          }
          cancel();
          if (isOpen()) {
            return;
          }
          const p = props.peek();
          timer = later(() => {
            timer = undefined;
            m.send("open", undefined);
          }, p.openDelay);
        },
        /** Closes after closeDelay; a pending open is cancelled. */
        hide(): void {
          cancel();
          if (!isOpen()) {
            return;
          }
          const p = props.peek();
          timer = later(() => {
            timer = undefined;
            m.send("close", { reason: "programmatic" });
          }, p.closeDelay);
        },
        isOpen,
      },
      view() {
        const p = props();
        const open = isOpen();
        const current = phase();
        // The card keeps its content while it fades: an exiting layer that
        // emptied itself would animate an empty box.
        const showing = open || current === "exiting";
        // Parts: none. The card is the panel and the panel is the root, so it
        // keeps no marker - "panel" would also hand it the command palette's
        // [role="dialog"][data-part="panel"] layout rules - and its content is
        // the host's own children rather than a part the component names.
        return {
          tag: "div",
          portal: true,
          // The post-patch hook: layer, position and presence follow the patch.
          ref: (element) => {
            if (element instanceof HTMLElement) {
              panel = element;
              sync();
            } else {
              panel = undefined;
            }
          },
          attrs: {
            role: "dialog",
            "data-slot": "hover-card-content",
            "aria-label": p.label === "" ? undefined : p.label,
            "data-state": open ? "open" : "closed",
            [STARTING_STYLE_ATTRIBUTE]: current === "entering" ? "" : undefined,
            [ENDING_STYLE_ATTRIBUTE]: current === "exiting" ? "" : undefined,
            inert: current === "exiting" ? "" : undefined,
            hidden: showing ? undefined : true,
          },
          children: showing ? [...p.children] : [],
        };
      },
      mount(element) {
        panel = element;
        element.style.position = "fixed";
        element.style.left = "0";
        element.style.top = "0";
        mounted = true;
        presence = bindLayerPresence(element, {
          isOpen,
          phase: (next) => phase.set(next),
        });
        sync();

        return () => {
          mounted = false;
          presence?.stop();
          presence = undefined;
          cancel();
          deactivate();
          panel = undefined;
        };
      },
    };
  },
});
