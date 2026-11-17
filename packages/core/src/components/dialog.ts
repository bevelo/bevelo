// A dialog: one modal panel over the page, with the overlay policy delegated.
//
// The component owns the open/closed graph and the markup; the document belongs
// to platform.ts, so this file never installs an Escape listener or walks the
// page to make it inert. It asks for a layer (`pushLayer`), binds the layer's
// dismissals to the panel (`bindDismissals`), traps focus while modal, and hands
// focus back on close through the release `rememberFocus` returns, whose
// destination — the trigger, the document, or nowhere — is the popups
// foundation's `decideFocusRestore` decision rather than this component's.
//
// Three decisions shape the rest:
//
// 1. The panel stays mounted while closed and is hidden with the `hidden`
//    attribute. Unmounting it would make "focus the panel when it opens" a
//    race against the renderer's microtask: the side effect runs before the
//    patch that creates the element. A stable element makes the order
//    deterministic, and `hidden` is the browser's own "not rendered" answer
//    rather than a stylesheet convention.
// 2. Layer work happens after the patch, not inside `view()`. The view stays
//    pure; the panel's `ref` callback is re-created on every render, so it runs
//    once per patch (after attributes and children are applied) and that is
//    where the DOM side effects are synchronized. `mount` does the first pass.
// 3. The panel is the component's root and the backdrop is a portalled child of
//    it. The renderer appends a portalled child after its portalled parent, so
//    the backdrop would paint above the panel; `sync` puts the backdrop first
//    in the shared layer root, which is the one DOM fact the description tree
//    cannot express (a portal child is not in its parent's childNodes). The
//    backdrop is still registered as owned by the panel, so platform would count
//    a press on it as inside; the backdrop therefore dismisses on its own and
//    the shared handler is only for presses beyond it.
//
// Dismissal reasons. The family shares "escape-key", "outside-press",
// "close-press" and "imperative". Escape and outside presses arrive through
// bindDismissals; "close-press" is a close control a configuration renders
// itself (alert-dialog's Cancel button); "imperative" is api.close() or a
// configuration's own button.
//
// A non-dismissible dialog defers the dismissal to the platform: its dismissal
// handler returns `false`, so platform leaves Escape unprevented and an outside
// press unswallowed. Nothing closes, nothing is reported; a host-level shortcut
// or the page beneath still sees the gesture. That is the documented "deferred
// dismissal": the overlay declines, the layer does not claim it.
//
// Controlled use works like collapsible: a present `open` prop is the truth the
// view reads, the machine only tracks the uncontrolled fallback, and every
// request is reported through `onOpenChange` so the host can update its own
// state instead of fighting a second copy.
//
// @stable — follows semver.

import { contentSlot, defineComponent, panelSlot, prop } from "../component";
import type { ResolvedProps, SetupContext, SetupResult, Slots } from "../component";
import type { AttrValue, Child, Description } from "../render";
import { instanceIdFor, lazyInstanceId } from "../id";
import {
  bindDismissals,
  bindLayerPresence,
  ENDING_STYLE_ATTRIBUTE,
  focusFirst,
  pushLayer,
  rememberFocus,
  STARTING_STYLE_ATTRIBUTE,
  trapFocus,
} from "../platform";
import type { DismissReason, Layer, LayerPhase, LayerPresence } from "../platform";

/** The two states every dialog-family overlay shares. */
export type DialogStates = "closed" | "open";

/** What gets focus when the panel opens. */
export type DialogInitialFocus = "first" | "panel" | "none";

/** Where the panel's accessible role comes from: a dialog or an alert dialog. */
export type DialogRole = "dialog" | "alertdialog";

/** Why a dialog-family overlay closed. Two reasons come from platform, two are
 * produced by the component family itself. */
export type DialogDismissReason = DismissReason | "close-press" | "imperative";

/** The shared family events. */
export interface DialogEvents {
  /** Open requested by the host through the api. */
  open: { reason: DialogDismissReason };
  /** Close requested by the host or by a dismissal. */
  close: { reason: DialogDismissReason };
  /** The api's one-call toggle. */
  toggle: { reason: DialogDismissReason };
  /** The controlled prop arriving as a value; never reported back. */
  sync: { open: boolean };
}

/** The machine's context is empty: the state name is the whole truth. */
type NoContext = Record<never, never>;

/** What a configuration's own controls may ask for. */
export interface DialogControls {
  /** A dismissal that respects `dismissible`; false means it was deferred. */
  dismiss(reason: DialogDismissReason): boolean;
  /** Closes regardless of `dismissible` (a button the configuration renders). */
  close(reason: DialogDismissReason): void;
  /** Opens regardless of the current state. */
  open(): void;
  /** Whether the panel is currently open. */
  isOpen(): boolean;
}

/**
 * The shared prop schema. alert-dialog and drawer spread this and only override
 * defaults or add their own props, so the family cannot drift apart.
 */
export const dialogProps = {
  /** The host's value. A present value makes the dialog controlled. */
  open: prop.data<boolean>(),
  /** What is open when the host does not control it. */
  defaultOpen: prop.boolean(false),
  /** Modal dialogs make the page inert, lock scroll and trap focus. */
  modal: prop.boolean(true),
  /** When false, Escape and outside presses are deferred, not handled. */
  dismissible: prop.boolean(true),
  /** What receives focus when the panel opens. */
  initialFocus: prop.choice(["first", "panel", "none"] as const, "first"),
  /** The panel's accessible name; the configurations that show a title (drawer,
   * alert-dialog) render it as that heading. */
  label: prop.text("Dialog"),
  /** The panel's id, and the prefix its description id derives from. Pass it for
   * a stable id in server-rendered output; generated when absent. */
  id: prop.text(""),
  /** Supporting text rendered inside the panel and wired to aria-describedby. */
  description: prop.text(""),
  /** The panel's body content. */
  children: prop.list<Child>([]),
  /** Reports every request to open or close; the host owns what follows. */
  onOpenChange: prop.fn<(open: boolean, reason: DialogDismissReason) => void>(),
};

/** The schema the shared setup understands; configurations extend it. */
export type DialogSchema = typeof dialogProps;

/** The imperative surface every dialog-family component exposes. */
export interface DialogApi {
  /** What is open right now. */
  isOpen(): boolean;
  /** Reports an open request. */
  open(): void;
  /** Reports a close request. */
  close(): void;
  /** Flips the current state. */
  toggle(): void;
}

/** A configuration's hook to add to the panel's attributes (drawer does: side
 * and an inline size). */
export interface DialogSetupOptions<S extends DialogSchema> {
  /** The panel's role; defaults to "dialog". */
  role?: DialogRole;
  /** The reference this configuration ports, which is the stem of its
   * `data-slot` names (`dialog-content`, `alert-dialog-content`,
   * `drawer-content`). Defaults to "dialog". */
  family?: string;
  /** Extra panel attributes, merged after the family's own. */
  panelAttrs?(props: ResolvedProps<S>): Record<string, AttrValue>;
  /**
   * Whether the panel shows the label as its title heading, and is named by it
   * (aria-labelledby) rather than by aria-label.
   *
   * A configuration opts in when nothing else renders a title for it: drawer and
   * alert-dialog own their whole panel, while the plain dialog leaves the heading
   * to the React layer's host-rendered title part - rendering a second copy from
   * the label would paint the same words twice.
   */
  titled?: boolean;
  /** Extra children rendered before the body, inside the panel (the drawer's
   * grabber). */
  leading?(props: ResolvedProps<S>, controls: DialogControls): readonly Child[];
  /**
   * The panel's body region, when the configuration's body is an element of its
   * own rather than the panel itself.
   *
   * Omitted (every configuration but the sheet), the content slot and the host's
   * children are siblings of the panel's generated chrome: the slot first, the
   * children after the title and the description. A configuration whose body
   * scrolls (the sheet) has to own that region - the hand-off reads the element
   * a pull scrolls before the panel moves - so it returns the region here with
   * the adapter's content slot and the host's children inside it. The family
   * still renders the panel slot, the title, the description and the actions
   * around it, so nothing else about the panel changes.
   */
  body?(
    props: ResolvedProps<S>,
    content: Description,
    children: readonly Child[],
  ): readonly Child[];
  /** Extra children appended after the body, inside the panel. */
  actions?(props: ResolvedProps<S>, controls: DialogControls): readonly Child[];
  /** Called when a dismissal (Escape, outside press, close-press) proceeded,
   * not when a configuration's own button called `controls.close`. */
  onDismissReason?(reason: DialogDismissReason, props: ResolvedProps<S>): void;
  /**
   * Called for every request the family reports, after `onOpenChange` and with
   * the same pair: a change of state, a configuration's own button and an api
   * call all arrive here exactly once.
   *
   * The sheet uses it to name its own dismiss report (`onDismiss`): the reason
   * belongs to every close path, so the hook is the reporting seam rather than a
   * second close path a configuration would have to wrap the api to observe.
   */
  onReport?(open: boolean, reason: DialogDismissReason, props: ResolvedProps<S>): void;
  /**
   * The reduced-motion answer for the layer's own entry and exit. Omitted, the
   * document's media query decides; a configuration with its own prop (drawer)
   * passes it so one reduced-motion source drives the whole component.
   */
  reducedMotion?(props: ResolvedProps<S>): boolean;
}

/**
 * Builds the dialog-family setup. dialog, alert-dialog and drawer call it with
 * their own prop schema and thin options; there is exactly one copy of the
 * layer, focus and dismissal logic.
 */
export function setupDialog<S extends DialogSchema>(
  context: SetupContext<S>,
  options: DialogSetupOptions<S> = {},
): SetupResult<DialogApi> {
  const { props, scope, machine } = context;
  const role: DialogRole = options.role ?? "dialog";
  // The alias namespace is the ported reference's, not ours: its stylesheets
  // select the family name, and the role is not always it (an alert dialog's
  // role is "alertdialog").
  const family = options.family ?? "dialog";
  // Lazy, so a host-supplied id costs no counter value: the panel's id is the
  // prefix its description derives from, which is what keeps the pair stable
  // across a server render and the hydration that follows it.
  const autoId = lazyInstanceId("dialog");
  const panelId = (): string => instanceIdFor(props.peek().id, autoId);
  const titleId = (): string => `${panelId()}-title`;
  const descriptionId = (): string => `${panelId()}-description`;
  // The host's content slot. It is the panel's first child so its element has a
  // stable position: the description paragraph, the host's description children
  // and the action row all come and go after it, which is what keeps a portal
  // target valid across patches.
  const slots: Slots = {};
  // The layer's entry/exit phase, rendered into the panel and the backdrop
  // rather than written to them: `bindLayerPresence` only decides when it
  // changes, so a patch during the exit keeps `data-ending-style` and the
  // missing `hidden` instead of restoring the closed look halfway through the
  // animation. Two signals because the panel and the backdrop are two elements
  // that can settle at different times.
  const panelPhase = context.signal<LayerPhase>("idle");
  const backdropPhase = context.signal<LayerPhase>("idle");
  // One reduced-motion answer for both elements, read when a phase starts rather
  // than subscribed to: a preference change mid-exit has already been honoured by
  // the exit that is playing.
  const reducedMotion = options.reducedMotion
    ? (): boolean => options.reducedMotion?.(props.peek()) === true
    : undefined;

  const m = machine<DialogStates, NoContext, DialogEvents>({
    initial: props.peek().defaultOpen ? "open" : "closed",
    create: () => ({}),
    states: {
      closed: {
        on: {
          open: {
            to: "open",
            effect: (_context, event) => report(true, event.reason),
          },
          toggle: {
            to: "open",
            effect: (_context, event) => report(true, event.reason),
          },
          // Only a value that differs is a transition, so a host re-rendering
          // with the same value never announces a change.
          sync: { guard: (_context, event) => event.open, to: "open" },
        },
      },
      open: {
        on: {
          close: {
            to: "closed",
            effect: (_context, event) => report(false, event.reason),
          },
          toggle: {
            to: "closed",
            effect: (_context, event) => report(false, event.reason),
          },
          sync: { guard: (_context, event) => !event.open, to: "closed" },
        },
      },
    },
  });

  function report(open: boolean, reason: DialogDismissReason): void {
    const current = props.peek();
    current.onOpenChange?.(open, reason);
    options.onReport?.(open, reason, current);
  }

  // The uncontrolled state is the machine's; the controlled state is the prop.
  // This effect is the one crossing: it copies the prop into the graph so both
  // agree, and it never reports back a value the host already owns.
  scope.effect(() => {
    const controlled = props().open;
    if (controlled !== undefined) {
      m.send("sync", { open: controlled });
    }
  });

  const isOpen = (): boolean => props.peek().open ?? m.state.peek() === "open";

  /** Reports a request without touching machine state when controlled. */
  const request = (target: boolean, reason: DialogDismissReason): void => {
    if (props.peek().open !== undefined) {
      // The controlled path reports the same way the machine's effect does, so
      // `onReport` sees one call per request whichever side owns the value.
      report(target, reason);
      return;
    }
    m.send(target ? "open" : "close", { reason });
  };

  const dismiss = (reason: DialogDismissReason): boolean => {
    const current = props.peek();
    if (!current.dismissible) {
      // Deferred to the platform: the layer leaves the dismissal unanswered, so
      // Escape stays unprevented and the press reaches the page.
      return false;
    }
    request(false, reason);
    options.onDismissReason?.(reason, current);
    return true;
  };

  const controls: DialogControls = {
    dismiss,
    close: (reason) => request(false, reason),
    open: () => request(true, "imperative"),
    isOpen,
  };

  const focusInitial = (current: ResolvedProps<S>): void => {
    if (!panel) {
      return;
    }
    if (current.initialFocus === "none") {
      return;
    }
    if (current.initialFocus === "panel") {
      panel.focus();
      return;
    }
    // The panel itself is the fallback: focusFirst returns it because it opted
    // into focus with tabindex -1 when there is nothing tabbable inside.
    focusFirst(panel);
  };

  let panel: HTMLElement | undefined;
  let backdropElement: HTMLElement | undefined;
  let mounted = false;
  let layer: Layer | undefined;
  let layerModal: boolean | undefined;
  let unbindDismissals: (() => void) | undefined;
  let untrap: (() => void) | undefined;
  // The focus hand-back for the open period, and whether the panel ever moved
  // focus into itself: the two facts `decideFocusRestore` (through the release
  // `rememberFocus` returns) needs to choose between the opener, the document and
  // leaving focus alone.
  let releaseFocus: ReturnType<typeof rememberFocus> | undefined;
  let tookInitialFocus = false;
  let panelPresence: LayerPresence | undefined;
  let backdropPresence: LayerPresence | undefined;

  const mountLayer = (current: ResolvedProps<S>): void => {
    if (!panel) {
      return;
    }
    releaseFocus = rememberFocus();
    tookInitialFocus = current.initialFocus !== "none";
    layer = pushLayer(panel, { modal: current.modal });
    layerModal = current.modal;
    unbindDismissals = bindDismissals(panel, (reason) => dismiss(reason));
    if (current.modal) {
      untrap = trapFocus(panel);
    }
    focusInitial(current);
  };

  const unmountLayer = (restore: boolean): void => {
    untrap?.();
    untrap = undefined;
    unbindDismissals?.();
    unbindDismissals = undefined;
    // Releasing the layer restores inertness and the scroll lock before focus is
    // handed back: a trigger that is still inert cannot take it.
    layer?.release();
    layer = undefined;
    layerModal = undefined;
    if (restore && panel) {
      // Scoped to this dialog's opener, so it can never put focus where a later
      // overlay took it. Where it goes — the opener, the document, or nowhere —
      // is `decideFocusRestore`'s decision, not this component's.
      releaseFocus?.({ panel, tookFocus: tookInitialFocus });
    }
    releaseFocus = undefined;
    tookInitialFocus = false;
  };

  /**
   * Brings the document in line with the rendered state. Runs from `mount` for
   * the first render and from the panel ref after every patch, so it always
   * sees the panel after its attributes (including `hidden`) were applied.
   */
  const sync = (): void => {
    if (!mounted || !panel) {
      return;
    }
    // The presence helpers are ref-driven: this runs after every patch, which is
    // the only moment the renderer's attributes and children are all in place.
    panelPresence?.update();
    syncBackdropPresence();
    const current = props.peek();
    const open = current.open ?? m.state.peek() === "open";
    if (open) {
      if (!layer) {
        mountLayer(current);
        ensureStackOrder();
        return;
      }
      if (layerModal !== current.modal) {
        // The modality changed while open: the layer's modal option is fixed at
        // push time, so replace the layer but keep the remembered focus.
        untrap?.();
        untrap = undefined;
        unbindDismissals?.();
        unbindDismissals = undefined;
        layer.release();
        layer = undefined;
        layer = pushLayer(panel, { modal: current.modal });
        layerModal = current.modal;
        unbindDismissals = bindDismissals(panel, (reason) => dismiss(reason));
        if (current.modal) {
          untrap = trapFocus(panel);
        }
      }
      ensureStackOrder();
      return;
    }
    if (layer) {
      unmountLayer(true);
    }
  };

  /**
   * Binds the backdrop's presence when it exists and releases it when the panel
   * stops being modal. The backdrop is a second element with the same entry and
   * exit (base.css fades it alongside the panel), so it gets its own phase.
   */
  const syncBackdropPresence = (): void => {
    if (backdropElement) {
      if (!backdropPresence) {
        backdropPresence = bindLayerPresence(backdropElement, {
          isOpen,
          phase: (next) => backdropPhase.set(next),
          ...(reducedMotion ? { reducedMotion } : {}),
        });
      }
      backdropPresence.update();
      return;
    }
    if (backdropPresence) {
      backdropPresence.stop();
      backdropPresence = undefined;
      backdropPhase.set("idle");
    }
  };

  /**
   * Puts the portalled backdrop before the portalled panel in the layer root.
   * Description order cannot do it (the backdrop is appended after its parent),
   * and the renderer tracks each portal by identity, not by sibling position,
   * so moving the node here is stable across patches.
   */
  const ensureStackOrder = (): void => {
    if (!panel || !backdropElement) {
      return;
    }
    const parent = panel.parentElement;
    if (parent && backdropElement.parentElement === parent && backdropElement.nextSibling !== panel) {
      parent.insertBefore(backdropElement, panel);
    }
  };

  return {
    slots,
    api: {
      isOpen,
      open: () => request(true, "imperative"),
      close: () => request(false, "imperative"),
      toggle: () => request(!isOpen(), "imperative"),
    },
    mount() {
      mounted = true;
      sync();
      if (panel) {
        panelPresence = bindLayerPresence(panel, {
          isOpen,
          phase: (next) => panelPhase.set(next),
          ...(reducedMotion ? { reducedMotion } : {}),
        });
        panelPresence.update();
      }
      return () => {
        panelPresence?.stop();
        panelPresence = undefined;
        backdropPresence?.stop();
        backdropPresence = undefined;
        mounted = false;
        unmountLayer(true);
        // The panel and the backdrop are portalled into the shared layer root.
        // A host that removes the panel would leave the backdrop behind, so
        // dispose removes both: it is the one moment the component knows they
        // are no longer wanted.
        panel?.remove();
        backdropElement?.remove();
        panel = undefined;
        backdropElement = undefined;
      };
    },
    view() {
      const current = props();
      const open = current.open ?? m.state() === "open";
      const state = open ? "open" : "closed";
      const panelPhaseNow = panelPhase();
      const backdropPhaseNow = backdropPhase();
      const described = current.description !== "";
      // A title is a real element, not an aria-label: the panel is named by the
      // heading that labels it, and the host gets the element a screen reader and
      // a stylesheet both read. A configuration that does not show one keeps the
      // label as the name, and an empty label names nothing either way.
      const titled = options.titled === true && current.label !== "";
      const panelAttrs: Record<string, AttrValue> = {
        role,
        id: panelId(),
        "data-slot": `${family}-content`,
        // A dialog root is a focus landing site, never a tab stop: tabindex -1
        // lets `focusFirst` fall back to it without adding it to the tab order.
        tabindex: -1,
        "aria-modal": current.modal ? "true" : undefined,
        "aria-labelledby": titled ? titleId() : undefined,
        "aria-label": titled ? undefined : current.label || undefined,
        "aria-describedby": described ? descriptionId() : undefined,
        "data-state": state,
        "data-role": role,
        "data-modal": current.modal ? "" : undefined,
        "data-dismissible": current.dismissible ? "" : undefined,
        // While the exit plays, the closed panel is still in the document: the
        // stylesheet's [data-ending-style] rule is what it fades with, and
        // `inert` keeps a screen reader on the page rather than in a layer that
        // is already dismissed (focus has left and the background inert is gone).
        [STARTING_STYLE_ATTRIBUTE]: panelPhaseNow === "entering" ? "" : undefined,
        [ENDING_STYLE_ATTRIBUTE]: panelPhaseNow === "exiting" ? "" : undefined,
        inert: panelPhaseNow === "exiting" ? "" : undefined,
        hidden: open || panelPhaseNow === "exiting" ? undefined : true,
        ...options.panelAttrs?.(current),
      };
      // Parts: the panel is the root (the component is the panel, so a marker
      // there would say nothing, and "panel" is the command palette's name for
      // its own dialog root). The title and the description are real elements,
      // rendered here so every configuration of the family gets the same pair in
      // the same order; a close control stays a configuration's own (alert-dialog's
      // Cancel, drawer's close), because what closes a dialog is part of its
      // contract and not of the shared panel.
      // Slots: the content slot is the adapter's target and stays first; the
      // panel slot follows it, in the panel body, where a host composes the
      // panel's own parts. Both slots sit before the generated chrome so a patch
      // never has to move them, and the content slot keeps index 0 because the
      // adapters and slots.test.ts read it from there. A configuration that needs
      // something above the slots (drawer's grabber) supplies it through
      // `leading`, which is the one position the slots cannot give up.
      const content = contentSlot(slots, "content", "div");
      // A configuration with a body of its own (the sheet's scroll region)
      // arranges the content slot and the host's children there; every other
      // configuration gets the family's arrangement, where the slot is the
      // panel's first child and the children follow the generated chrome.
      const arranged =
        options.body !== undefined
          ? options.body(current, content, current.children)
          : undefined;
      const body: Child[] = [
        ...(options.leading?.(current, controls) ?? []),
        ...(arranged ?? [content]),
        panelSlot(slots, "div"),
      ];
      if (titled) {
        body.push({
          tag: "h2",
          attrs: {
            id: titleId(),
            "data-part": "title",
            "data-slot": `${family}-title`,
          },
          children: [current.label],
        });
      }
      if (described) {
        body.push({
          tag: "p",
          attrs: {
            id: descriptionId(),
            "data-part": "description",
            "data-slot": `${family}-description`,
          },
          children: [current.description],
        });
      }
      if (arranged === undefined) {
        body.push(...current.children);
      }
      if (options.actions) {
        body.push(...options.actions(current, controls));
      }
      const backdrop: Child = current.modal
        ? {
            tag: "div",
            portal: true,
            ref: (element) => {
              backdropElement = element instanceof HTMLElement ? element : undefined;
            },
            attrs: {
              "data-dialog-backdrop": "",
              "data-slot": `${family}-backdrop`,
              "data-state": state,
              "aria-hidden": "true",
              [STARTING_STYLE_ATTRIBUTE]: backdropPhaseNow === "entering" ? "" : undefined,
              [ENDING_STYLE_ATTRIBUTE]: backdropPhaseNow === "exiting" ? "" : undefined,
              hidden: open || backdropPhaseNow === "exiting" ? undefined : true,
            },
            on: {
              // platform counts a press on a portalled child as inside the
              // panel, so the backdrop dismisses itself; sync has already put it
              // before the panel in the layer root.
              pointerdown: (event) => {
                if (dismiss("outside-press")) {
                  event.preventDefault();
                  event.stopPropagation();
                }
              },
            },
          }
        : null;
      return {
        tag: "div",
        portal: true,
        // A fresh ref per render is the post-patch hook: render.ts calls it
        // after attributes and children are applied, which is the first moment
        // DOM side effects can run against the open panel.
        ref: (element) => {
          if (element instanceof HTMLElement) {
            panel = element;
            sync();
          } else {
            panel = undefined;
          }
        },
        attrs: panelAttrs,
        children: [backdrop, ...body],
      };
    },
  };
}

export const dialog = defineComponent({
  name: "dialog",
  props: dialogProps,
  setup(context) {
    return setupDialog(context);
  },
});
