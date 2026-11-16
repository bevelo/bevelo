// A popover: a panel that appears next to an anchor element the host owns.
//
// The host keeps the trigger. It passes an `anchor` function and calls
// api.open()/close()/toggle() from whatever gesture it wants (a button press, a
// keyboard shortcut, a menu command), which keeps this component free of a
// second opinion about what opens it. What the component does own is the panel:
// one portalled div, positioned against the anchor and dismissed by Escape or by
// a press outside it.
//
// The panel is a dialog even when it is not modal. A popover holds interactive
// content (a form, a list of commands) and a screen reader has to be told to stop
// reading the page behind it; aria-modal is only claimed when `modal` is true,
// because that is the only case where the page really is unavailable.
//
// Placement is the positioning engine's job; this component only decides when to
// ask it. The engine writes `transform` and `data-placement` directly onto the
// panel, so the view never declares those attributes — a render would otherwise
// overwrite the freshest measurement with an older prop.
//
// Three interface decisions worth naming:
//
// - A closed panel stays in the layer root as an empty, `hidden` element instead
//   of being removed. A component's root tag is fixed for its lifetime and the
//   spec asks for a component that renders only the panel, so there is no
//   wrapper to keep the slot in the host's tree. Everything observable (role,
//   label, placement, dismissal, focus) exists only while open, and the hidden
//   element has no children and cannot be focused.
// - An outside press on the anchor is not a dismissal. The press is the host's
//   trigger doing its job, and closing here as well would make it toggle the
//   panel back open in the same gesture. Every other outside press closes.
// - `disabled` is a veto, not a second trigger: it closes an open panel and
//   refuses open()/toggle(), while close() always works so an open panel can
//   never get stuck. It does not disable the host's trigger for it.
//
// @stable — follows semver.

import { PANEL_SLOT, contentSlot, defineComponent, panelSlot, prop } from "../component";
import type { Slots } from "../component";
import { PLACEMENTS, positionElement } from "../engines/positioning";
import type { Placement, PositionBinding } from "../engines/positioning";
import {
  bindDismissals,
  bindLayerPresence,
  ENDING_STYLE_ATTRIBUTE,
  focusFirst,
  lockScroll,
  rememberFocus,
  setInertOuter,
  STARTING_STYLE_ATTRIBUTE,
  trapFocus,
} from "../platform";
import type { DismissReason, LayerPhase, LayerPresence } from "../platform";
import type { Child } from "../render";

/** The two states of the panel. */
export type PopoverStates = "closed" | "open";

/** Why a close happened; the machine does not act on it, the host can. */
export type PopoverCloseReason = DismissReason | "programmatic";

/** What can move the panel between its states. */
export interface PopoverEvents {
  open: undefined;
  close: { reason: PopoverCloseReason };
  toggle: undefined;
  /** The host's controlled value arriving as a prop. */
  set: { open: boolean };
}

type NoContext = Record<never, never>;

export const popover = defineComponent({
  name: "popover",
  props: {
    /** The host's value. A present value makes the panel controlled. */
    open: prop.data<boolean>(),
    /** What is open when the host does not control it. */
    defaultOpen: prop.boolean(false),
    /** Refuses every open the component itself can perform. */
    disabled: prop.boolean(false),
    /** Whether the rest of the page is inert while the panel is open. */
    modal: prop.boolean(false),
    /** Preferred side; flips when there is no room. */
    placement: prop.choice(PLACEMENTS, "bottom"),
    /** Gap between the anchor and the panel, in pixels. */
    offset: prop.number(8),
    /** Accessible name for the panel. */
    label: prop.text(""),
    /** The anchor element; read again on every reposition. */
    anchor: prop.fn<() => Element | undefined>(),
    /** Reported whenever the open value changes. */
    onOpenChange: prop.fn<(open: boolean) => void>(),
    /** Panel content. */
    children: prop.list<Child>([]),
  },
  setup({ props, scope, machine, signal }) {
    // The host's content slot. It exists whether the panel is open or closed and
    // is always the panel's first child, so a React portal's target never changes
    // when the panel opens (and its state survives the close/open round trip).
    const slots: Slots = {};
    // The panel's entry/exit phase: the view renders it, so a patch during the
    // exit cannot drop data-ending-style or restore `hidden` early.
    const phase = signal<LayerPhase>("idle");
    const m = machine<PopoverStates, NoContext, PopoverEvents>({
      // A disabled panel starts closed and does not reopen by itself when the
      // veto lifts: `defaultOpen` is the initial state, not an intention the
      // component keeps retrying. A controlled host re-opens it by value.
      initial: props.peek().defaultOpen && !props.peek().disabled ? "open" : "closed",
      create: () => ({}),
      states: {
        closed: {
          on: {
            open: {
              // A disabled panel does not open: no transition, no report.
              guard: () => !props.peek().disabled,
              to: "open",
              effect: () => props.peek().onOpenChange?.(true),
            },
            toggle: {
              guard: () => !props.peek().disabled,
              to: "open",
              effect: () => props.peek().onOpenChange?.(true),
            },
            set: {
              // The host's channel: a controlled value opens the panel even
              // though a disabled one refuses the component's own events.
              guard: (_context, event) => event.open && !props.peek().disabled,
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
            toggle: {
              guard: () => !props.peek().disabled,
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

    // Controlled state is the prop; the machine's state is only the
    // uncontrolled fallback. Copying the prop into the graph keeps both in step
    // for any props change, and a repeated value is a refused transition.
    scope.effect(() => {
      const p = props();
      if (p.open !== undefined) {
        m.send("set", { open: p.open });
      }
    });

    // Disabling closes an open panel and stops it reopening later. Rendering
    // already treats disabled as closed; the machine has to agree, or lifting
    // the prop would bring the old state back.
    scope.effect(() => {
      const p = props();
      if (p.disabled && m.state() === "open") {
        m.send("close", { reason: "programmatic" });
      }
    });

    const isOpen = (): boolean => {
      // Both the machine and the props are read, even when the prop decides:
      // an effect subscribed to this must run for a controlled change too.
      const machineOpen = m.state() === "open";
      const p = props();
      if (p.disabled) {
        return false;
      }
      return p.open ?? machineOpen;
    };

    // ---------------------------------------------------------------------
    // The DOM side: created in mount so its effects run after the render
    // effect and therefore see the patched panel.
    // ---------------------------------------------------------------------
    let panel: HTMLElement | undefined;
    let active = false;
    let binding: PositionBinding | undefined;
    let bindingAnchor: Element | undefined;
    let bindingPlacement: Placement | undefined;
    let bindingOffset = 0;
    let releaseDismissals: (() => void) | undefined;
    let releaseTrap: (() => void) | undefined;
    let releaseInert: (() => void) | undefined;
    let releaseScroll: (() => void) | undefined;
    /** The focus hand-back a modal panel holds while it is open. */
    let releaseFocus: ReturnType<typeof rememberFocus> | undefined;
    let focused = false;
    /**
     * Whether focus was inside the panel when it last was: read when the panel
     * closes, because the close render empties the panel and the browser's focus
     * loss on that removal is not the user moving focus.
     */
    let focusHeld = false;
    let mounted = false;
    let presence: LayerPresence | undefined;

    const onPanelFocusIn = (): void => {
      focusHeld = true;
    };

    const onPanelFocusOut = (event: FocusEvent): void => {
      const target = event.target;
      // A removed node loses focus with no related target; that is this
      // component's own close emptying the panel, not a move to decide about.
      if (target instanceof Node && !target.isConnected) {
        return;
      }
      const next = event.relatedTarget;
      focusHeld = next instanceof Node && panel !== undefined && panel.contains(next);
    };

    /**
     * Brings the document in line with the rendered panel. Runs from the panel's
     * ref after every patch — the renderer applies attributes and children before
     * calling it, so this is the first moment the new state (and the content it
     * rendered) is readable. A `scope.effect` would also work, but effects are
     * ordered by when they last subscribed, and this has to follow the render.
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

    const resolveAnchor = (): Element | undefined => props.peek().anchor?.();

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
        // An open panel with no anchor has no placement to advertise.
        panel.removeAttribute("data-placement");
        return;
      }
      if (
        binding &&
        bindingAnchor === anchor &&
        bindingPlacement === p.placement &&
        bindingOffset === p.offset
      ) {
        binding.update();
        return;
      }
      binding?.destroy();
      binding = positionElement(anchor, panel, { placement: p.placement, offset: p.offset });
      bindingAnchor = anchor;
      bindingPlacement = p.placement;
      bindingOffset = p.offset;
    };

    const activate = (): void => {
      if (!panel || active) {
        return;
      }
      active = true;
      const p = props.peek();
      releaseDismissals = bindDismissals(panel, (reason, event) => {
        const anchor = resolveAnchor();
        if (reason === "outside-press" && anchor && event.target instanceof Node) {
          if (anchor.contains(event.target)) {
            // The trigger was pressed. It decides whether the panel closes, so
            // the press is left alone; closing here would make the same click
            // reopen the panel from the host's own handler.
            return false;
          }
        }
        m.send("close", { reason });
        return true;
      });
      if (p.modal) {
        releaseFocus = rememberFocus();
        focused = true;
        focusHeld = true;
        panel.addEventListener("focusin", onPanelFocusIn);
        panel.addEventListener("focusout", onPanelFocusOut);
        releaseTrap = trapFocus(panel);
        releaseInert = setInertOuter(true, [panel]);
        releaseScroll = lockScroll(panel.ownerDocument);
        focusFirst(panel, { fallback: panel });
      }
      syncPosition();
    };

    const deactivate = (): void => {
      if (!active) {
        return;
      }
      active = false;
      releaseDismissals?.();
      releaseDismissals = undefined;
      releaseTrap?.();
      releaseTrap = undefined;
      releaseScroll?.();
      releaseScroll = undefined;
      releaseInert?.();
      releaseInert = undefined;
      binding?.destroy();
      binding = undefined;
      bindingAnchor = undefined;
      bindingPlacement = undefined;
      panel?.removeAttribute("data-placement");
      panel?.removeEventListener("focusin", onPanelFocusIn);
      panel?.removeEventListener("focusout", onPanelFocusOut);
      if (focused) {
        focused = false;
        // After the inert release, because focus cannot land on an inert
        // trigger. Where it lands is `decideFocusRestore`'s answer: the opener
        // when it can still take focus, the document when it cannot, and nowhere
        // at all when the user moved focus themselves. `focusInside` is passed
        // because the close render empties the panel before this runs.
        if (panel) {
          releaseFocus?.({ panel, tookFocus: true, focusInside: focusHeld });
        }
      }
      releaseFocus = undefined;
      focusHeld = false;
    };

    return {
      slots,
      api: {
        /** Opens the panel, unless disabled. */
        open(): void {
          m.send("open", undefined);
        },
        /** Closes the panel; always allowed, because a stuck panel is worse. */
        close(): void {
          m.send("close", { reason: "programmatic" });
        },
        toggle(): void {
          m.send("toggle", undefined);
        },
        /** What is on screen right now, controlled prop included. */
        isOpen,
      },
      view() {
        const p = props();
        const open = isOpen();
        const current = phase();
        // The closing panel still shows its content: a layer that emptied itself
        // as it started fading would animate an empty box. Everything that
        // describes a dialog (role, name, aria-modal) is still tied to `open`, so
        // the accessible tree drops it the moment it is dismissed.
        const showing = open || current === "exiting";
        // Parts: none. The panel is the root - the element the host already
        // holds - so a marker on it would be a root marker, and "panel" is
        // base.css's name for the command palette's own dialog root
        // ([role="dialog"][data-part="panel"]), which would restyle every
        // popover. A host reaches the panel as the root part and through the
        // layer root the platform keeps it in.
        return {
          tag: "div",
          portal: true,
          // A fresh ref per render: the post-patch hook that keeps the layer,
          // the position and the presence phase in line with the patch.
          ref: (element) => {
            if (element instanceof HTMLElement) {
              panel = element;
              sync();
            } else {
              panel = undefined;
            }
          },
          attrs: {
            // Everything that describes a dialog exists only while it is open:
            // a closed panel keeps its hidden element but exposes no role and
            // no name, so the a11y tree contract matches the module header.
            role: open ? "dialog" : undefined,
            "aria-label": open && p.label !== "" ? p.label : undefined,
            "aria-modal": open && p.modal ? "true" : undefined,
            "data-slot": "popover-content",
            "data-state": open ? "open" : "closed",
            "data-disabled": p.disabled ? "" : undefined,
            // The exit attributes the ported stylesheets select; `inert` keeps
            // the fading panel out of the keyboard order and the a11y tree.
            [STARTING_STYLE_ATTRIBUTE]: current === "entering" ? "" : undefined,
            [ENDING_STYLE_ATTRIBUTE]: current === "exiting" ? "" : undefined,
            inert: current === "exiting" ? "" : undefined,
            // Focus may enter the panel when it holds nothing tabbable: the
            // dialog itself is then the only thing that can receive focus.
            tabindex: -1,
            hidden: showing ? undefined : true,
          },
          // Slots first, then the description children the schema still accepts.
          // The panel slot is last and keyed: it renders in both states, so an
          // open/close cycle changes the children's length around it, and only a
          // key lets the patch keep the host's part nodes instead of reusing the
          // slot's element for the first content child.
          children: showing
            ? [
                contentSlot(slots, "content", "div"),
                ...p.children,
                panelSlot(slots, "div", PANEL_SLOT),
              ]
            : [contentSlot(slots, "content", "div"), panelSlot(slots, "div", PANEL_SLOT)],
        };
      },
      mount(element) {
        panel = element;
        // The panel's containing block, written once: viewport coordinates from
        // getBoundingClientRect only make sense for a fixed element, and this is
        // layout, not state — a render must never touch the attributes the
        // positioning engine writes.
        element.style.position = "fixed";
        element.style.left = "0";
        element.style.top = "0";
        mounted = true;
        presence = bindLayerPresence(element, {
          isOpen,
          phase: (next) => phase.set(next),
        });
        // The initial patch is already applied; sync sees the first state.
        sync();

        return () => {
          mounted = false;
          presence?.stop();
          presence = undefined;
          deactivate();
          panel = undefined;
        };
      },
    };
  },
});
