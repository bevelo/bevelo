// A tooltip: a short text label attached to an anchor the host owns.
//
// The host drives it through api.show()/hide() from pointer and focus events,
// because those events belong to the anchor, and the anchor belongs to the host.
// What the component owns is the delay policy and the panel: a portalled
// role="tooltip" element that is placed next to the anchor and dismissed by
// Escape.
//
// Three decisions worth stating:
//
// - Delays are props, not constants. `delayDuration` stops a tooltip flickering
//   open as the pointer crosses a toolbar; `closeDelay` gives the pointer time to
//   travel from the anchor into the tooltip. Both run through the injected
//   `schedule` function so a host can share one animation clock across overlays
//   and a test can advance time without waiting for it.
// - A tooltip never takes focus. It has no tabindex, no focus trap and no
//   initial focus: a tooltip is a description, and moving focus into a
//   description would strand a keyboard user. Escape closes it, which is the one
//   dismissal that does not need a gesture on the anchor.
// - An outside press is not a dismissal. The press belongs to whatever the user
//   aimed at, and declining it lets the host's own pointer handling decide
//   (usually hiding the tooltip on the way out). Only Escape closes without the
//   host asking.
//
// The text is rendered even while closed, under `hidden`, so that
// `aria-describedby` pointing at the id keeps describing the anchor: browsers
// compute a description from a referenced element whether or not it is visible.
//
// @stable — follows semver.

import { contentSlot, defineComponent, prop } from "../component";
import type { Slots } from "../component";
import { PLACEMENTS, positionElement } from "../engines/positioning";
import type { Placement, PositionBinding } from "../engines/positioning";
import { inputProfile, readMediaSnapshot } from "../foundation/platform";
import { instanceIdFor, lazyInstanceId } from "../id";
import {
  bindDismissals,
  bindLayerPresence,
  ENDING_STYLE_ATTRIBUTE,
  STARTING_STYLE_ATTRIBUTE,
} from "../platform";
import type { LayerPhase, LayerPresence } from "../platform";
import type { Child } from "../render";

/** A scheduled callback that can still be called off. */
export interface ScheduleHandle {
  cancel(): void;
}

/**
 * How the component waits. The default is a setTimeout wrapper; a host with its
 * own clock (an animation scheduler, a test) passes one and every delay in the
 * component follows it.
 */
export type Schedule = (run: () => void, delayMs: number) => ScheduleHandle;

/** The default scheduler: one setTimeout per delay. */
export const scheduleWithTimeout: Schedule = (run, delayMs) => {
  const timer = setTimeout(run, delayMs);
  return {
    cancel() {
      clearTimeout(timer);
    },
  };
};

export type TooltipStates = "closed" | "open";

export interface TooltipEvents {
  open: undefined;
  close: { reason: "escape-key" | "programmatic" };
  set: { open: boolean };
}

type NoContext = Record<never, never>;

export const tooltip = defineComponent({
  name: "tooltip",
  props: {
    /** The text the tooltip shows and announces. */
    label: prop.text(""),
    /**
     * Content nodes; the rich form of `label`. They render after the content slot
     * and the label is the fallback when there are none, so a host that already
     * passes a label keeps working.
     */
    children: prop.list<Child>([]),
    /** The host's value. A present value makes the tooltip controlled. */
    open: prop.data<boolean>(),
    /** What is shown when the host does not control it. */
    defaultOpen: prop.boolean(false),
    /** How long show() waits before opening, in milliseconds. */
    delayDuration: prop.number(400),
    /** How long hide() waits before closing, in milliseconds. */
    closeDelay: prop.number(100),
    /** The anchor element; read again on every reposition. */
    anchor: prop.fn<() => Element | undefined>(),
    /** Preferred side; flips when there is no room. */
    placement: prop.choice(PLACEMENTS, "top"),
    /** The element's id, for aria-describedby. Generated when empty. */
    id: prop.text(""),
    /** Reported whenever the open value changes. */
    onOpenChange: prop.fn<(open: boolean) => void>(),
    /** The clock the delays run on. Defaults to setTimeout. */
    schedule: prop.fn<Schedule>(),
  },
  setup({ props, scope, machine, signal }) {
    const autoId = lazyInstanceId("tooltip");
    // The bubble's entry/exit phase, rendered by the view so a patch during the
    // exit keeps the attribute the stylesheet animates with.
    const phase = signal<LayerPhase>("idle");
    // The host's content slot: always rendered, even while the bubble is hidden,
    // so a portal target exists before the tooltip ever opens and the host's
    // nodes survive the open/close cycle.
    const slots: Slots = {};

    const m = machine<TooltipStates, NoContext, TooltipEvents>({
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
      // Read both: an effect subscribed to this has to run for a controlled
      // value change as well as for a machine transition.
      const machineOpen = m.state() === "open";
      const p = props();
      return p.open ?? machineOpen;
    };

    // One pending delay at a time. show() replaces a pending close and hide()
    // replaces a pending open, which is what makes a quick pointer round-trip
    // cancel cleanly instead of racing two timers.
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

    /**
     * Whether the device offers hover at all.
     *
     * A tooltip is a hover affordance, and "can this device hover" is the
     * platform foundation's input-profile question: false on a coarse pointer
     * with no trackpad — a phone — where a bubble the pointer opened could never
     * be closed by that pointer leaving. A window that cannot be asked has no
     * answer, and the snapshot's own conservative fallback (no hover) is used,
     * because an affordance nobody can trigger is better than one nobody can
     * dismiss.
     */
    const hoverAvailable = (): boolean => {
      const view = panel?.ownerDocument.defaultView;
      return view !== null && view !== undefined && inputProfile(readMediaSnapshot(view)).hovers;
    };

    /**
     * Brings the document in line with the rendered bubble: runs from the panel's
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
        // An open panel with no anchor has no placement to advertise; a stale
        // one would position the stylesheet's arrow against a side that is no
        // longer true.
        panel.removeAttribute("data-placement");
        return;
      }
      if (
        binding &&
        bindingAnchor === anchor &&
        bindingPlacement === p.placement
      ) {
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
      releaseDismissals = bindDismissals(panel, (reason) => {
        if (reason !== "escape-key") {
          // The tooltip's lifetime is the host's pointer/focus handling; a
          // press elsewhere is not ours to interpret.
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
      slots,
      api: {
        /**
         * Opens after delayDuration; a pending close is cancelled.
         *
         * Does nothing where the input cannot hover: this is the one entry point
         * that means "the pointer arrived", and it is the only place the device
         * can be consulted without changing the controlled value, which remains
         * the host's truth.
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
          }, p.delayDuration);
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
        // Parts: none. The bubble is the panel and the panel is the root, so it
        // keeps no marker; the text inside is the panel's own content, not a
        // title part, and a tooltip has no close control to name.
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
            role: "tooltip",
            "data-slot": "tooltip-content",
            id: instanceIdFor(p.id, autoId),
            "data-state": open ? "open" : "closed",
            [STARTING_STYLE_ATTRIBUTE]: current === "entering" ? "" : undefined,
            [ENDING_STYLE_ATTRIBUTE]: current === "exiting" ? "" : undefined,
            // A closing bubble is out of the a11y tree even while it fades; the
            // id stays, so aria-describedby keeps resolving.
            inert: current === "exiting" ? "" : undefined,
            // Referenced by aria-describedby: hidden while closed, still part
            // of the description the anchor computes. The exit keeps it visible
            // to CSS for the length of its animation.
            hidden: open || current === "exiting" ? undefined : true,
          },
          // Slot first, then the description channel (children, else the label).
          children: [
            contentSlot(slots, "content", "div"),
            ...(p.children.length > 0 ? p.children : [p.label]),
          ],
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
