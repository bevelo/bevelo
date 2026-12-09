// The DOM half of a panel positioned against an anchor: tooltip, hover card,
// select, combobox and popover. Each commit it advances the panel between
// closed and open, positions it against the anchor while open (rebuilding only
// when the anchor or the placement changed, since the engine fixes the placement
// at build time), and advances its entry and exit phases.
//
// While open it holds the dismissals the component owns, the focus it took when
// it moves focus in or is modal, and, for a modal panel, a focus trap, an inert
// page and a scroll lock. On close it releases them in that order and hands
// focus back, after the page is no longer inert, because an inert trigger
// cannot take focus.
//
// Every adapter keeps the panel element and calls `sync` after each commit and
// `dispose` when the panel goes away.
//
// @stable

import { bindDismissals, bindFocusFlow, bindLayerPresence, focusFirst, lockScroll, promoteTopLayer, rememberFocus, setInertOuter, trackFocusHeld, trapFocus } from "@bevelo/dom";
import type { DismissalOptions, DismissReason, LayerPhase, LayerPresence } from "@bevelo/dom";
import { positionElement, resolvePositionAnchorTarget } from "../engines/positioning";
import { outsidePressFocusRestore } from "../foundation/popups/focus-restore";
import type { OutsidePressFocusRestore } from "../foundation/popups/focus-restore";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import type {
  PopupPlacement,
  PositionAnchor,
  PositionBinding,
  PositionElementOptions,
} from "../engines/positioning";

/** A specific element focus may move to: a selector, an element, or a probe. */
export type PopupFocusTarget = (string & {}) | HTMLElement | (() => HTMLElement | null | undefined);

/** Where focus goes when a panel opens. */
export type PopupInitialFocus = "first" | "panel" | "none" | PopupFocusTarget;

/** Where focus goes when a panel closes while focus is inside it. */
export type PopupFinalFocus = "trigger" | "none" | PopupFocusTarget;

/** What the panel's primitive offers. Both members are optional: a panel may own neither. */
export interface AnchoredPanelApi {
  isOpen(): boolean;
  /** Receives entry and exit phases; omitted, the panel has no presence. */
  setPhase?(phase: LayerPhase): void;
  /** Hears an entry or exit finish, with the open value it settled on. */
  panelSettled?(open: boolean): void;
  /** Handles Escape and outside presses while open; answer false to decline. Omitted, the panel owns no dismissal. */
  dismiss?(reason: DismissReason, event: Event): boolean | void;
  /** Hears an anchor still on the page stop rendering while open. */
  anchorHidden?(): void;
  /**
   * Hears focus leave a non-modal panel that moves focus in: to an element
   * outside it and its anchor, out of the page by Tab, or into an iframe.
   */
  focusOut?(event: Event): void;
}

export interface AnchoredPanelOptions extends PositionElementOptions {
  /** The element or rectangle object to position against while open; undefined leaves the panel unpositioned. */
  readonly anchor: PositionAnchor | undefined;
  /** `"trap-focus"` traps focus alone; `true` also makes the page inert and locks scroll. */
  readonly modal?: boolean | "trap-focus" | undefined;
  /**
   * Moves focus into the panel on open (its first tabbable, or the panel
   * itself; the panel itself after a touch press, so no on-screen keyboard
   * appears) and hands it back to the element that had it on close.
   */
  readonly focusOnOpen?: boolean;
  /**
   * Where focus goes when the panel opens with `focusOnOpen`: the first tabbable
   * (the default), the panel itself, nowhere, or a selector/element/probe inside
   * the panel.
   */
  readonly initialFocus?: PopupInitialFocus;
  /** Where focus goes on close while focus is inside; a selector is document-wide. Defaults to the trigger chain. */
  readonly finalFocus?: PopupFinalFocus | undefined;
  /** Lifts the panel into the top layer while open (the default). An inline panel stays in its place in the page. */
  readonly topLayer?: boolean;
  readonly reducedMotion?: () => boolean;
  /** How much of an outside press the panel keeps to itself, read when it opens. */
  readonly press?: Pick<DismissalOptions, "consume" | "shield"> | undefined;
}

export interface AnchoredPanel {
  sync(panel: HTMLElement | null, options: AnchoredPanelOptions): void;
  /**
   * Moves the panel's phase to the primitive's open value. Call it when that
   * value changes, before the commit renders it, so the closing commit already
   * carries the exit.
   */
  advance(): void;
  dispose(): void;
}

/** How long after a touch press an open still counts as caused by it, in ms. */
const TOUCH_OPEN_WINDOW = 1000;
/** How long an outside press remains the cause of the close it requested, in ms. */
const OUTSIDE_PRESS_CLOSE_WINDOW = 1000;

const PRESS_FOCUSABLE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "summary",
  "[tabindex]",
  "[contenteditable]",
].join(",");

function pressTarget(event: Event): Element | undefined {
  const first = typeof event.composedPath === "function" ? event.composedPath()[0] : undefined;
  const node = first instanceof Node ? first : event.target instanceof Node ? event.target : null;
  return node instanceof Element ? node : node?.parentElement ?? undefined;
}

function isFocusablePressTarget(event: Event): boolean {
  const target = pressTarget(event)?.closest(PRESS_FOCUSABLE_SELECTOR);
  return target instanceof HTMLElement
    && target.getAttribute("aria-disabled") !== "true"
    && !target.matches(":disabled");
}

function resolveFocusTarget(target: PopupFocusTarget, root: ParentNode): HTMLElement | undefined {
  if (typeof target === "function") {
    return target() ?? undefined;
  }
  if (typeof target === "string") {
    return root.querySelector<HTMLElement>(target) ?? undefined;
  }
  return target;
}

function resolveAnchorElement(anchor: PositionAnchor, doc: Document): Element | undefined {
  const target = resolvePositionAnchorTarget(anchor, doc);
  return target instanceof Element ? target : undefined;
}

function moveInitialFocus(panel: HTMLElement, setting: PopupInitialFocus | undefined, touch: boolean): void {
  if (setting === "none") {
    return;
  }
  if (setting === "panel" || (touch && (setting === undefined || setting === "first"))) {
    panel.focus({ preventScroll: true });
    return;
  }
  if (setting === undefined || setting === "first") {
    focusFirst(panel, { fallback: panel });
    return;
  }
  const target = resolveFocusTarget(setting, panel);
  if (target !== undefined) {
    target.focus({ preventScroll: true });
    const active = panel.ownerDocument.activeElement;
    if (active !== null && (active === target || target.contains(active))) {
      return;
    }
  }
  focusFirst(panel, { fallback: panel });
}

type MutablePositionOptions = { -readonly [Key in keyof PositionElementOptions]: PositionElementOptions[Key] };

export function createAnchoredPanel(api: AnchoredPanelApi): AnchoredPanel {
  let element: HTMLElement | null = null;
  let presence: LayerPresence | undefined;
  let active = false;
  let releaseDismissals: (() => void) | undefined;
  let releaseFlow: (() => void) | undefined;
  let releaseTrap: (() => void) | undefined;
  let releaseInert: (() => void) | undefined;
  let releaseScroll: (() => void) | undefined;
  let releaseTopLayer: (() => void) | undefined;
  let releaseFocus: ReturnType<typeof rememberFocus> | undefined;
  // Kept from focus events: the close render may empty the panel before the
  // release runs, and the document cannot say where focus was then.
  let focusTracker: ReturnType<typeof trackFocusHeld> | undefined;
  let binding: PositionBinding | undefined;
  let boundAnchor: PositionAnchor | undefined;
  let boundPlacement: PopupPlacement | undefined;
  let activeFinalFocus: PopupFinalFocus | undefined;
  let outsidePressFocus: { readonly restore: OutsidePressFocusRestore; readonly at: number } | undefined;
  let activationVersion = 0;
  // Mutated in place and re-read by `binding.update()`, so a change to anything
  // but the placement applies on the next measurement without a rebuild.
  const position: MutablePositionOptions = {
    ...(api.anchorHidden === undefined ? {} : { onAnchorHidden: () => api.anchorHidden?.() }),
  };
  let reduced: (() => boolean) | undefined;
  // Only an open that follows a closed sync moves focus: a panel open from its
  // first sync was there with the page, and taking focus would steal it. A
  // modal one still takes it, because the page behind it is inert.
  let seenClosed = false;
  // The last press's pointer type and when it landed, so an open a tap caused
  // can focus the panel itself rather than a text field inside it.
  let lastPress: { type: string; at: number } | undefined;
  let stopPressWatch: (() => void) | undefined;
  const watchPresses = (doc: Document): void => {
    stopPressWatch?.();
    const onPointer = (event: PointerEvent): void => {
      lastPress = { type: event.pointerType, at: event.timeStamp };
    };
    const onKey = (): void => {
      lastPress = undefined;
    };
    doc.addEventListener("pointerdown", onPointer, true);
    doc.addEventListener("keydown", onKey, true);
    stopPressWatch = () => {
      doc.removeEventListener("pointerdown", onPointer, true);
      doc.removeEventListener("keydown", onKey, true);
    };
  };
  const openedByTouch = (doc: Document): boolean => {
    const now = doc.defaultView?.performance.now();
    return lastPress?.type === "touch" && now !== undefined && now - lastPress.at < TOUCH_OPEN_WINDOW;
  };

  const unposition = (): void => {
    binding?.destroy();
    binding = undefined;
    boundAnchor = undefined;
    boundPlacement = undefined;
  };

  const activate = (panel: HTMLElement, options: AnchoredPanelOptions): void => {
    active = true;
    activationVersion += 1;
    releaseTopLayer = options.topLayer === false ? undefined : promoteTopLayer(panel);
    const dismiss = api.dismiss;
    const isolatesPage = options.modal === true;
    const trapsFocus = isolatesPage || options.modal === "trap-focus";
    // A non-modal panel that takes focus sits in the page's Tab order right
    // after its anchor, and focus leaving it closes it.
    const flows = !trapsFocus && options.focusOnOpen === true;
    const anchor = options.anchor;
    const anchorElement = (): Element | undefined =>
      anchor === undefined ? undefined : resolveAnchorElement(anchor, panel.ownerDocument);
    const focusOut = api.focusOut;
    const consume = options.press?.consume ?? "pointerdown";
    const onDismiss = (reason: DismissReason, event: Event): boolean | void => {
      const accepted = dismiss === undefined ? false : dismiss.call(api, reason, event);
      if (reason !== "outside-press") {
        outsidePressFocus = undefined;
      } else if (accepted === false) {
        outsidePressFocus = undefined;
      } else {
        outsidePressFocus = {
          restore: outsidePressFocusRestore({
            type: event.type,
            focusable: isFocusablePressTarget(event),
            consumed: consume !== "none",
          }),
          at: performance.now(),
        };
      }
      return accepted;
    };
    if (dismiss !== undefined || (flows && focusOut !== undefined)) {
      releaseDismissals = bindDismissals(
        panel,
        onDismiss,
        {
          ...options.press,
          inside: () => [anchorElement()],
          ...(flows && focusOut !== undefined
            ? { onFocusOut: (event: Event) => focusOut.call(api, event), windowBlur: "iframe" as const }
            : {}),
        },
      );
    }
    if (flows && anchorElement() instanceof HTMLElement) {
      releaseFlow = bindFocusFlow(panel, () => {
        const current = anchorElement();
        return current instanceof HTMLElement && current.isConnected ? current : null;
      });
    }
    if (trapsFocus || options.focusOnOpen === true) {
      // A panel that moves focus in hands it back on close, modal or not: the
      // element that had it is the one a keyboard user expects to return to.
      releaseFocus = rememberFocus();
      focusTracker = trackFocusHeld(panel, trapsFocus);
    }
    if (trapsFocus) {
      releaseTrap = trapFocus(panel);
    }
    if (isolatesPage) {
      releaseInert = setInertOuter(true, [panel]);
      releaseScroll = lockScroll(panel.ownerDocument);
    }
    if (options.focusOnOpen === true && (seenClosed || trapsFocus)) {
      moveInitialFocus(panel, options.initialFocus, openedByTouch(panel.ownerDocument));
    }
  };

  const deactivate = (): void => {
    active = false;
    releaseTopLayer?.();
    releaseTopLayer = undefined;
    releaseDismissals?.();
    releaseDismissals = undefined;
    releaseFlow?.();
    releaseFlow = undefined;
    releaseTrap?.();
    releaseTrap = undefined;
    releaseScroll?.();
    releaseScroll = undefined;
    releaseInert?.();
    releaseInert = undefined;
    unposition();
    if (element !== null) {
      element.removeAttribute("data-placement");
      const held = focusTracker?.held() ?? false;
      focusTracker?.release();
      focusTracker = undefined;
      const pressFocus = outsidePressFocus;
      outsidePressFocus = undefined;
      const restore = pressFocus !== undefined && performance.now() - pressFocus.at <= OUTSIDE_PRESS_CLOSE_WINDOW
        ? pressFocus.restore
        : undefined;
      const handBackFocus = releaseFocus;
      if (handBackFocus !== undefined) {
        const panel = element;
        const finalFocus = activeFinalFocus ?? "trigger";
        const target = finalFocus === "trigger" || finalFocus === "none"
          ? undefined
          : resolveFocusTarget(finalFocus, panel.ownerDocument);
        const returnsFocus = restore === true || restore === "later";
        const handBack = (): void => handBackFocus({
          panel,
          tookFocus: true,
          focusInside: returnsFocus ? true : held,
          target,
          leaveFocus: finalFocus === "none" || restore === false,
        });
        if (restore === "later") {
          const version = activationVersion;
          setTimeout(() => {
            if (version === activationVersion && !active) handBack();
          });
        } else {
          handBack();
        }
      }
    } else {
      outsidePressFocus = undefined;
      focusTracker?.release();
      focusTracker = undefined;
    }
    releaseFocus = undefined;
  };

  return {
    sync(panel, options) {
      if (panel === null) return;
      reduced = options.reducedMotion;
      activeFinalFocus = options.finalFocus;
      if (panel !== element) {
        presence?.stop();
        presence = undefined;
        if (active) deactivate();
        element = panel;
        if (options.focusOnOpen === true) watchPresses(panel.ownerDocument);
        const phase = api.setPhase;
        if (phase !== undefined) {
          presence = bindLayerPresence(panel, {
            isOpen: () => api.isOpen(),
            phase: (next) => {
              phase.call(api, next);
              if (next === "idle") api.panelSettled?.(api.isOpen());
            },
            ...(reduced === undefined ? {} : { reducedMotion: () => reduced?.() ?? false }),
          });
        }
      }

      const open = api.isOpen();
      if (open && !active) activate(panel, options);
      else if (!open && active) deactivate();
      if (!open) seenClosed = true;

      // A stale placement would put the stylesheet's arrow on a side that is no
      // longer true, so an unpositioned panel loses it.
      const against = open ? (options.anchor ?? undefined) : undefined;
      if (against === undefined) {
        unposition();
        panel.removeAttribute("data-placement");
      } else {
        position.offset = options.offset;
        position.alignOffset = options.alignOffset;
        position.padding = options.padding;
        position.boundary = options.boundary;
        position.arrow = options.arrow;
        position.arrowPadding = options.arrowPadding;
        if (binding !== undefined && boundAnchor === against && boundPlacement === options.placement) {
          binding.update();
        } else {
          binding?.destroy();
          position.placement = options.placement;
          binding = positionElement(against, panel, position);
          boundAnchor = against;
          boundPlacement = options.placement;
        }
      }

      presence?.update();
    },
    advance() {
      presence?.update();
    },
    dispose() {
      stopPressWatch?.();
      stopPressWatch = undefined;
      presence?.stop();
      presence = undefined;
      if (active) deactivate();
      unposition();
      element = null;
    },
  };
}

// The slot-binding surface: the same controller, driven by the kernel's mount
// and commit rhythm instead of an adapter's refs and effects. The trigger slot
// registers its element so the panel can position against it and can tell a
// press on the trigger apart from an outside press; neither side knows the
// other's element, the registry keys both on the one api they share.

const anchorRegistry = new WeakMap<object, HTMLElement>();

/** Registers the trigger element the sibling panel positions against. */
export function bindAnchoredTrigger<Options extends PrimitiveOptions, State, Api>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  anchorRegistry.set(ctx.api as object, el);
  return () => {
    if (anchorRegistry.get(ctx.api as object) === el) {
      anchorRegistry.delete(ctx.api as object);
    }
  };
}

export interface AnchoredPanelSlotConfig {
  readonly placement?: PopupPlacement;
  readonly focusOnOpen?: boolean;
  readonly modal?: boolean;
  /** Handles Escape and outside presses while open; answer false to decline. */
  readonly dismiss?: (reason: DismissReason, event: Event) => boolean | void;
  readonly reducedMotion?: () => boolean;
}

/**
 * Binds one panel element to its anchored lifecycle: positioning against the
 * registered trigger while open, dismissals, and the modal focus and scroll
 * choreography. The first sync runs at mount; every later commit re-syncs.
 */
export function bindAnchoredPanel<Options extends PrimitiveOptions, State, Api extends AnchoredPanelApi>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
  config: AnchoredPanelSlotConfig,
): () => void {
  const api = ctx.api;
  const dismiss = (reason: DismissReason, event: Event): boolean | void => {
    if (reason === "outside-press") {
      const anchor = anchorRegistry.get(api as object);
      const target = event.target;
      // A press on the trigger is the host's own toggle; closing here would
      // make the same click reopen the panel from its handler.
      if (anchor !== undefined && target instanceof Node && anchor.contains(target)) {
        return false;
      }
    }
    return config.dismiss?.(reason, event);
  };
  const panel = createAnchoredPanel({
    isOpen: () => api.isOpen(),
    ...(api.setPhase === undefined
      ? {}
      : { setPhase: (phase: LayerPhase) => api.setPhase?.(phase) }),
    dismiss,
  });
  const sync = (): void => {
    panel.sync(el, {
      anchor: anchorRegistry.get(api as object),
      ...(config.placement === undefined ? {} : { placement: config.placement }),
      ...(config.focusOnOpen === undefined ? {} : { focusOnOpen: config.focusOnOpen }),
      ...(config.modal === undefined ? {} : { modal: config.modal }),
      ...(config.reducedMotion === undefined ? {} : { reducedMotion: config.reducedMotion }),
    });
  };
  sync();
  const offCommit = ctx.onCommit?.(sync);
  const offState = ctx.subscribeFirst?.(() => panel.advance());
  return () => {
    offCommit?.();
    offState?.();
    panel.dispose();
  };
}
