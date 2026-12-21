// A compound tooltip for React: the host's element is the anchor, the kit owns
// the bubble and its delays.
//
// The root owns the open value and publishes it through context; TooltipContent
// mounts @bevelo/core's tooltip through the ordinary React adapter. Every part
// reads the root's context, so a part works at any depth below <Tooltip>,
// including inside the host's own components. Six decisions are worth naming:
//
// 1. TooltipTrigger clones the host's element; it does not wrap it and does not
//    render a button. The ref it adds is how the root learns the anchor. The
//    hover/focus wiring cannot be props for the same reason the popover's cannot:
//    a kit child consumes the props its schema declares, so onPointerEnter would
//    be dropped. The trigger therefore attaches native pointer, focus, click and
//    keydown listeners to the resolved element and hands each to the root's
//    gestures, which own the hover rules: the pointer may cross to the bubble,
//    keyboard focus (and only keyboard focus) opens it, and a press closes it
//    until the pointer leaves.
//
// 2. The delays go through the core tooltip's api and its injected scheduler.
//    The compound root does not own a clock: it calls show()/hide() on a
//    `createTooltipController()` it keeps internally, which is where
//    delayDuration/closeDelay live, and it forwards the root's `schedule` prop
//    so a host or a test can share one clock. The ref the adapter hands back is
//    the bubble element, so the api is reached through that controller.
//
// 3. The bubble names or describes its trigger. A trigger with no name of its
//    own (an icon button) is labelled by the bubble at all times, which is why
//    the bubble's text stays rendered while it is hidden; any other trigger is
//    described by it while it is open. `type` forces either.
//
// 4. The open boolean is the root's; the core is always driven with it so the
//    trigger's aria attributes and the bubble cannot disagree. defaultOpen is
//    only the initial state, and onOpenChange reports every change with the
//    reason and the event behind it.
//
// 5. TooltipContent is the bubble, and its children have two shapes. Text is the
//    tooltip's label: the core tooltip accepts a sentence there and
//    the trigger's aria reference points at the element that renders it. JSX is
//    React content instead — the core tooltip renders a content slot, so the
//    adapter portals the host's markup into the bubble and a kit component
//    renders as itself. The label is left empty for that shape so the sentence is
//    not rendered twice. A `content` prop on the root renders the same bubble,
//    for a tooltip written without a TooltipContent; use one or the other.
//
// 6. TooltipTrigger also accepts `render`, replacing the host's child element
//    rather than adding anything: the trigger is the only element this layer
//    owns, and the bubble is core DOM. The function receives the attributes the
//    trigger would have carried (its aria reference to the bubble, plus the ref
//    that registers the anchor) and must spread them; the native listeners are
//    unchanged. TooltipContent therefore has no `render`, and its type says why.
//
// @stable — follows semver.

import {
  Fragment,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ComponentProps, ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { Placement, PopupPlacementProps, PositionAnchor, PrimitiveTooltipApi, Schedule } from "@bevelo/core";
import {
  isKeyboardFocus,
  pointerBridge,
  trackKeyboardFocus,
} from "@bevelo/core";
import type {
  HoverPopupChangeDetails,
  HoverPopupChangeReason,
} from "@bevelo/core/primitives/tooltip";
import { Tooltip as TooltipSurface, createTooltipController as createTooltipSurfaceController } from "./tooltip-surface";
import { announce } from "@bevelo/dom";
import { listen } from "@bevelo/runtime/events";
import { useShortcut, useShortcutHint } from "./shortcuts";
import { resolveClassName } from "./state-class";
import type { StateClassName } from "./state-class";
import { reactAttributes } from "./describe";
import { renderElement } from "./primitive";
import { isAttached } from "./controller";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import {
  asHTMLElement,
  assignRef,
  createOverlayController,
  idlePartState,
  isDevelopment,
  isIconOnlyChild,
  joinClassNames,
  nodeText,
  pickDOMAttrs,
  pickPlacement,
  requireScope,
  watchPointerBridge,
  type OverlayController,
  type OverlayOpenOptions,
} from "./compound-helpers";

export type TooltipController<TPayload = unknown> = OverlayController<TPayload, unknown>;

/** Creates a shared controller for `<Tooltip controller={...}>` and `<TooltipTrigger controller={...}>`. */
export const createTooltipController = createOverlayController;

export type TooltipOpenChangeReason = HoverPopupChangeReason;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The root's props. */
export interface TooltipProps<TPayload = unknown> extends PopupPlacementProps {
  /** The trigger and the content marker; only the parts are read. */
  readonly children?: ReactNode;
  /** The bubble's text, when the host does not write a TooltipContent. */
  readonly content?: ReactNode;
  /** The host's value. A present value makes the open state controlled. */
  readonly open?: boolean | undefined;
  /** What is shown when the host does not control it. */
  readonly defaultOpen?: boolean | undefined;
  /** How long show() waits before opening, in milliseconds. */
  readonly delayDuration?: number | undefined;
  /** How long hide() waits before closing, in milliseconds. */
  readonly closeDelay?: number | undefined;
  /**
   * Whether pressing the trigger closes the tooltip. Set it to `false` to keep
   * it open, like for a copy button whose tooltip turns into "Copied".
   * @defaultValue true
   */
  readonly closeOnPress?: boolean | undefined;
  /**
   * Whether the tooltip names its trigger (`"label"`) or describes it
   * (`"description"`). By default it names a trigger that has no name of its
   * own, like an icon button, and describes any other.
   */
  readonly type?: "label" | "description" | undefined;
  /** Preferred side for the bubble; flips when there is no room. */
  readonly placement?: Placement | undefined;
  /** Gap between anchor and tooltip. */
  readonly offset?: PopupPlacementProps["offset"] | undefined;
  /** An explicit anchor, used instead of the trigger element. */
  readonly anchor?: PositionAnchor | null | undefined;
  /** Shared imperative controller for detached TooltipTrigger instances. */
  readonly controller?: TooltipController<TPayload> | undefined;
  /** Reported whenever the open value changes, whoever changed it. */
  readonly onOpenChange?:
    | ((
        open: boolean,
        details: {
          cancel(): void;
          readonly reason: TooltipOpenChangeReason;
          readonly event?: Event | undefined;
        },
      ) => void)
    | undefined;
  /** The clock the delays run on. Defaults to setTimeout. */
  readonly schedule?: Schedule | undefined;
  /** Refuses every open: none of its triggers opens it, and an open one closes. */
  readonly disabled?: boolean | undefined;
  /**
   * A press opens the tooltip and a press closes it, and the pointer does not
   * open or close it. Focus still opens it from the keyboard, an outside press
   * closes it, and opening by press announces its text.
   */
  readonly toggleable?: boolean | undefined;
  /**
   * The keys that press every trigger, like `"mod+s"`. A trigger shows them as
   * `aria-keyshortcuts`, and a TooltipShortcut shows them formatted.
   */
  readonly shortcut?: string | undefined;
  /**
   * Reported when an open tooltip moves to another trigger, with that trigger's
   * `payload` and the event that moved it.
   */
  readonly onPayloadChange?:
    | ((payload: TPayload | undefined, details: HoverPopupChangeDetails) => void)
    | undefined;
}

/** Props of the trigger. */
export interface TooltipTriggerProps<TPayload = unknown>
  extends Omit<ComponentPropsWithoutRef<"button">, "type" | "className"> {
  readonly children?: ReactNode;
  /** A class name, or one computed from the trigger's open state. */
  readonly className?: StateClassName<PrimitiveState> | undefined;
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  readonly controller?: TooltipController<TPayload> | undefined;
  /** The data the tooltip's content receives while this trigger is the one it is anchored to. */
  readonly payload?: TPayload | undefined;
  /** Keys that press this trigger, overriding the tooltip's `shortcut`. */
  readonly shortcut?: string | undefined;
}

/** The state a bubble's class name reads. */
export interface TooltipContentState {
  readonly open: boolean;
  readonly state: "open" | "closed";
}

/** Props of the bubble's content marker. */
export interface TooltipContentProps<TPayload = unknown> extends PopupPlacementProps {
  readonly children?: ReactNode | ((state: { payload: TPayload | undefined }) => ReactNode);
  readonly anchor?: PositionAnchor | null | undefined;
  /** A class name, or one computed from the bubble's open state. */
  readonly className?: StateClassName<TooltipContentState> | undefined;
  readonly style?: CSSProperties | undefined;
  readonly placement?: Placement | undefined;
  readonly offset?: PopupPlacementProps["offset"] | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

export type TooltipArrowProps = ComponentProps<"div">;
export type TooltipShortcutProps = ComponentPropsWithoutRef<"span">;

// ---------------------------------------------------------------------------
// Reading helpers
// ---------------------------------------------------------------------------

/** The text a screen reader reads from an element, without its hidden parts. */
function spokenText(node: Node): string {
  let text = "";
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      text += child.nodeValue ?? "";
    } else if (
      child instanceof Element &&
      child.getAttribute("aria-hidden") !== "true" &&
      !child.hasAttribute("hidden")
    ) {
      text += spokenText(child);
    }
  }
  return text;
}

/** Whether a trigger has a name without the tooltip: text, a label, or a title. */
function hasOwnName(el: HTMLElement, contentId: string): boolean {
  const labelledby = el.getAttribute("aria-labelledby");
  return (
    (el.getAttribute("aria-label") ?? "").trim() !== "" ||
    (labelledby !== null && labelledby !== "" && labelledby !== contentId) ||
    (el.getAttribute("title") ?? "").trim() !== "" ||
    spokenText(el).trim() !== "" ||
    el.querySelector("img[alt]:not([alt=''])") !== null
  );
}

// ---------------------------------------------------------------------------
// The root's gestures: what the pointer, focus and presses on a trigger do
// ---------------------------------------------------------------------------

/** Why a press, focus or hover moved an open overlay to another trigger, for `onPayloadChange`. */
function reasonOf(event: Event): HoverPopupChangeDetails["reason"] {
  if (event.type === "focusin") return "trigger-focus";
  if (event.type === "click") return "trigger-press";
  return "trigger-hover";
}

interface GestureHost {
  readonly surface: PrimitiveTooltipApi;
  readonly closeOnPress: boolean;
  readonly toggleable: boolean;
  readonly activate: (trigger: HTMLElement, event: Event) => void;
}

/** How the open tooltip was opened, which decides what closes it. */
type Opener = "hover" | "keyboard" | "other";

interface TooltipGestures {
  setBubble(bubble: HTMLElement | null): void;
  enter(event: PointerEvent, trigger: HTMLElement): void;
  leave(event: PointerEvent, trigger: HTMLElement): void;
  enterBubble(event: PointerEvent): void;
  leaveBubble(event: PointerEvent): void;
  focus(event: FocusEvent, trigger: HTMLElement): void;
  blur(event: FocusEvent): void;
  press(event: MouseEvent, trigger: HTMLElement): void;
  escape(event: KeyboardEvent): void;
  dispose(): void;
}

/**
 * The surface a trigger's gestures act on, read live from the controller. The
 * tooltip's content may not be mounted (a host that renders `TooltipContent` only
 * when it wants it), and then nothing is attached: a press, hover or focus has no
 * surface to move, so it does nothing and the tooltip reads as closed. An
 * imperative call through the host's own controller still throws, as documented.
 */
function gestureSurface(controller: ReturnType<typeof createTooltipSurfaceController>): PrimitiveTooltipApi {
  return new Proxy({} as PrimitiveTooltipApi, {
    get(_target, key) {
      if (!isAttached(controller)) {
        return key === "isOpen" ? () => false : () => undefined;
      }
      return (controller as unknown as Record<PropertyKey, unknown>)[key];
    },
  });
}

function createTooltipGestures(host: () => GestureHost): TooltipGestures {
  let opener: Opener = "other";
  // Set by a pointer press that closed the tooltip, until the pointer leaves the trigger.
  let pressed = false;
  let bubble: HTMLElement | null = null;
  let active: HTMLElement | null = null;
  let stopBridge: (() => void) | undefined;
  let speaking: ReturnType<typeof setTimeout> | undefined;

  const surface = (): PrimitiveTooltipApi => host().surface;
  const stopWatching = (): void => {
    stopBridge?.();
    stopBridge = undefined;
  };
  const hoverOut = (event: PointerEvent): void => {
    stopWatching();
    surface().hide({ reason: "trigger-hover", event });
  };
  const take = (trigger: HTMLElement, event: Event): void => {
    active = trigger;
    host().activate(trigger, event);
  };

  return {
    setBubble(next) {
      bubble = next;
    },
    enter(event, trigger) {
      // A toggleable tooltip opens on a press, so the pointer arriving does nothing.
      if (event.pointerType === "touch" || pressed || host().toggleable) {
        return;
      }
      stopWatching();
      if (!surface().isOpen()) {
        opener = "hover";
      }
      take(trigger, event);
      surface().show({ reason: "trigger-hover", event });
    },
    leave(event, trigger) {
      pressed = false;
      if (event.pointerType === "touch" || host().toggleable) {
        return;
      }
      if (!surface().isOpen()) {
        // Drops a pending open.
        surface().hide({ reason: "trigger-hover", event });
        return;
      }
      if (opener !== "hover") {
        return;
      }
      if (bubble !== null) {
        stopWatching();
        stopBridge = watchPointerBridge(
          trigger,
          bubble,
          event.clientX,
          event.clientY,
          pointerBridge,
          hoverOut,
        );
        if (stopBridge !== undefined) {
          return;
        }
      }
      hoverOut(event);
    },
    enterBubble(event) {
      if (event.pointerType === "touch") {
        return;
      }
      stopWatching();
      if (surface().isOpen()) {
        // Cancels a pending close.
        surface().show({ reason: "trigger-hover", event });
      }
    },
    leaveBubble(event) {
      if (event.pointerType === "touch" || opener !== "hover") {
        return;
      }
      const to = event.relatedTarget;
      if (to instanceof Node && active?.contains(to)) {
        return;
      }
      surface().hide({ reason: "trigger-hover", event });
    },
    focus(event, trigger) {
      if (!isKeyboardFocus(trigger.ownerDocument)) {
        return;
      }
      opener = "keyboard";
      take(trigger, event);
      surface().show({ reason: "trigger-focus", event });
    },
    blur(event) {
      const to = event.relatedTarget;
      if (opener === "hover" || (to instanceof Node && bubble?.contains(to))) {
        return;
      }
      surface().close({ reason: "focus-out", event });
    },
    press(event, trigger) {
      // An aria-disabled trigger keeps the tooltip that says why it is unavailable.
      if (trigger.getAttribute("aria-disabled") === "true") {
        return;
      }
      if (host().toggleable) {
        // A press opens a closed tooltip and closes an open one. Opening announces
        // the text, and focus stays on the trigger.
        stopWatching();
        const wasOpen = surface().isOpen();
        opener = "other";
        take(trigger, event);
        surface().toggle({ reason: "trigger-press", event });
        clearTimeout(speaking);
        if (!wasOpen) {
          // Once the host has answered: a tooltip it kept closed says nothing.
          speaking = setTimeout(() => {
            if (bubble !== null && surface().isOpen()) {
              announce(spokenText(bubble).trim());
            }
          });
        }
        return;
      }
      if (!host().closeOnPress) {
        return;
      }
      stopWatching();
      pressed = event.detail > 0;
      surface().close({ reason: "trigger-press", event });
    },
    escape(event) {
      stopWatching();
      if (!surface().isOpen()) {
        // Drops a pending open; the key is left to whatever is beneath.
        surface().hide({ reason: "escape-key", event });
        return;
      }
      // Consumed, like the layer stack consumes the Escape it acts on, so the
      // overlay beneath (a popover holding this trigger) stays open.
      event.preventDefault();
      surface().close({ reason: "escape-key", event });
    },
    dispose() {
      stopWatching();
      clearTimeout(speaking);
    },
  };
}

// ---------------------------------------------------------------------------
// The root's context: the one open value plus the internally attached controller.
// ---------------------------------------------------------------------------

interface TooltipRoot {
  readonly open: boolean;
  readonly panelId: string;
  /** The element, rectangle, point or selector the bubble is positioned against. */
  readonly anchorElement: PositionAnchor | null;
  /** The root's own `anchor` prop, used when the content names none. */
  readonly anchor: TooltipProps["anchor"];
  readonly payload: unknown;
  readonly delayDuration: number;
  readonly closeDelay: number;
  readonly schedule: Schedule | undefined;
  readonly type: TooltipProps["type"];
  /** The keys that press the triggers, which a trigger without its own shortcut inherits. */
  readonly shortcut: string | undefined;
  readonly disabled: boolean;
  readonly toggleable: boolean;
  /** The root's placement props; the content's own win over these. */
  readonly placement: Record<string, unknown>;
  readonly surfaceController: ReturnType<typeof createTooltipSurfaceController>;
  readonly gestures: TooltipGestures;
  readonly request: (next: boolean, details?: HoverPopupChangeDetails) => void;
  readonly registerAnchor: (element: HTMLElement) => void;
  readonly unregisterAnchor: (element: HTMLElement) => void;
  readonly registerArrow: (element: HTMLElement | null) => void;
  readonly arrow: () => HTMLElement | undefined;
  readonly setTriggerPayload: (element: HTMLElement, payload: unknown) => void;
}

const TooltipContext = /* @__PURE__ */ createContext<TooltipRoot | null>(null);
/** The keys a Shortcut part shows: the enclosing trigger's, or the tooltip's. */
const TooltipShortcutContext = /* @__PURE__ */ createContext<string>("");

/** A controller's shortcut, published by the tooltip it is connected to and read by its triggers. */
interface ShortcutStore {
  value: string | undefined;
  readonly listeners: Set<() => void>;
}
const shortcutStores = /* @__PURE__ */ new WeakMap<object, ShortcutStore>();

function shortcutStoreOf(controller: object): ShortcutStore {
  let store = shortcutStores.get(controller);
  if (store === undefined) {
    store = { value: undefined, listeners: new Set() };
    shortcutStores.set(controller, store);
  }
  return store;
}

function publishShortcut(controller: object, value: string | undefined): void {
  const store = shortcutStoreOf(controller);
  if (store.value === value) {
    return;
  }
  store.value = value;
  for (const listener of store.listeners) {
    listener();
  }
}

function useTooltipRoot(part: string): TooltipRoot {
  return requireScope(useContext(TooltipContext), part, "Tooltip");
}

// ---------------------------------------------------------------------------
// The parts
// ---------------------------------------------------------------------------

/** The state a trigger's render function reads; a trigger has no machine. */
function triggerState(open: boolean): PrimitiveState {
  return idlePartState({ state: open ? "open" : "closed", open, expanded: open });
}

/**
 * The trigger: the host's element, cloned, wired for hover, focus and presses.
 *
 * The ref added by cloneElement is how the root learns the anchor. The listeners
 * are attached to the resolved element rather than passed as props because a kit
 * child would consume (and drop) them.
 *
 * With `render` the element is the host's render function's instead of a cloned
 * child, and the same ref and the same native listeners still land on it - the
 * two paths differ only in who writes the tag. The render function also receives
 * the attributes as props (translated by reactAttributes, like every wrapper's
 * render path), so the name or description is current in the same pass that
 * React renders.
 */
const EMPTY_TOOLTIP_STATE = { open: false, payload: undefined, anchor: null } as const;

export function TooltipTrigger<TPayload = unknown>(
  props: TooltipTriggerProps<TPayload>,
): ReactElement {
  const root = useContext(TooltipContext);
  const { render, children, controller, payload, className, style, shortcut, ...rest } = props;
  if (root === null && controller === undefined) {
    throw new Error("<TooltipTrigger> must be rendered inside <Tooltip> or passed a controller.");
  }
  // `render` names the anchor and the children are its content, the way every
  // other part takes a render prop. A child element is the anchor only when
  // there is no render, so both are allowed together and render wins.
  const single =
    render === undefined && isValidElement(children) && children.type !== Fragment
      ? (children as ReactElement<Record<string, unknown>>)
      : undefined;
  const cloneTarget = single && !isIconOnlyChild(single) ? single : undefined;
  const hostRef = useRef<Ref<unknown> | undefined>(undefined);
  hostRef.current =
    cloneTarget === undefined ? undefined : (cloneTarget.props as { ref?: Ref<unknown> }).ref;
  const elementRef = useRef<HTMLElement | null>(null);
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [unnamed, setUnnamed] = useState(false);
  const ctrlState = useSyncExternalStore(
    (cb) => (controller ? controller._subscribe(cb) : () => {}),
    () => (controller ? controller._getState() : EMPTY_TOOLTIP_STATE),
    () => EMPTY_TOOLTIP_STATE,
  );
  // A trigger connected through a controller shows the keys of the tooltip it is connected to.
  const remoteShortcut = useSyncExternalStore(
    (listener) => {
      if (controller === undefined) return () => {};
      const store = shortcutStoreOf(controller);
      store.listeners.add(listener);
      return () => {
        store.listeners.delete(listener);
      };
    },
    () => (controller === undefined ? undefined : shortcutStoreOf(controller).value),
    () => undefined,
  );
  const keys = shortcut ?? root?.shortcut ?? remoteShortcut;
  const hint = useShortcutHint(keys);
  const keyshortcuts = hint.ariaKeyshortcuts === "" ? undefined : hint.ariaKeyshortcuts;
  // The keys press this trigger, the same as a click on it.
  useShortcut(keys, () => elementRef.current?.click(), { layer: elementRef });
  const isTriggerOpen = controller
    ? Boolean(ctrlState.open && (ctrlState.anchor === null || ctrlState.anchor === element))
    : Boolean(root?.open && (root.anchorElement === null || root.anchorElement === element));
  const panelId = root?.panelId;
  const labels = (root?.type ?? (unnamed ? "label" : "description")) === "label";
  const labelledBy = panelId !== undefined && labels ? panelId : undefined;
  const describedBy = panelId !== undefined && !labels && isTriggerOpen ? panelId : undefined;
  const resolvedClassName = resolveClassName(className, triggerState(isTriggerOpen));

  const latest = useRef({ root, controller, payload });
  latest.current = { root, controller, payload };

  const setRef = useCallback((value: unknown) => {
    const resolved = asHTMLElement(value);
    elementRef.current = resolved;
    setElement((prev) => (prev === resolved ? prev : resolved));
    assignRef(hostRef.current, value);
  }, []);

  useLayoutEffect(() => {
    if (!element || root === null) {
      return;
    }
    root.setTriggerPayload(element, payload);
  });

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const cur = latest.current;
    if (!cur.controller) {
      cur.root?.registerAnchor(element);
    }
    trackKeyboardFocus(element.ownerDocument);
    // The client knows the trigger's name only once it is in the page.
    setUnnamed(!hasOwnName(element, cur.root?.panelId ?? ""));
    if (isDevelopment() && element.matches(":disabled")) {
      console.warn(
        "Tooltip: the trigger is a disabled button, which keyboard users cannot reach, so they never see its tooltip. Use aria-disabled and ignore its presses instead.",
      );
    }
    return () => {
      latest.current.root?.unregisterAnchor(element);
    };
  }, [element]);

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const write = (name: string, value: string | undefined): void => {
      if (value === undefined) {
        element.removeAttribute(name);
      } else {
        element.setAttribute(name, value);
      }
    };
    write("aria-labelledby", labelledBy);
    write("aria-describedby", describedBy);
    write("data-open", isTriggerOpen ? "" : undefined);
    return () => {
      element.removeAttribute("aria-labelledby");
      element.removeAttribute("aria-describedby");
      element.removeAttribute("data-open");
    };
  }, [element, isTriggerOpen, labelledBy, describedBy]);

  useLayoutEffect(() => {
    if (!element || keyshortcuts === undefined) {
      return;
    }
    element.setAttribute("aria-keyshortcuts", keyshortcuts);
    return () => element.removeAttribute("aria-keyshortcuts");
  }, [element, keyshortcuts]);

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const gestures = (): TooltipGestures | undefined =>
      latest.current.controller ? undefined : latest.current.root?.gestures;
    const openFromController = (): void => {
      const cur = latest.current;
      if (!cur.controller) {
        return;
      }
      const opts: OverlayOpenOptions<TPayload> = { anchor: element };
      void cur.controller.open(
        "payload" in props ? { ...opts, payload: cur.payload as TPayload } : opts,
      );
    };
    const closeFromController = (): void => {
      const cur = latest.current;
      if (cur.controller && cur.controller._getState().anchor === element) {
        cur.controller.close();
      }
    };
    const onEnter = (event: PointerEvent): void => {
      const gesture = gestures();
      if (gesture) {
        gesture.enter(event, element);
      } else if (event.pointerType !== "touch") {
        openFromController();
      }
    };
    const onLeave = (event: PointerEvent): void => {
      const gesture = gestures();
      if (gesture) {
        gesture.leave(event, element);
      } else {
        closeFromController();
      }
    };
    const onFocus = (event: FocusEvent): void => {
      const gesture = gestures();
      if (gesture) {
        gesture.focus(event, element);
      } else if (isKeyboardFocus(element.ownerDocument)) {
        openFromController();
      }
    };
    const onBlur = (event: FocusEvent): void => {
      const gesture = gestures();
      if (gesture) {
        gesture.blur(event);
      } else {
        closeFromController();
      }
    };
    const onClick = (event: MouseEvent): void => {
      gestures()?.press(event, element);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") {
        return;
      }
      const gesture = gestures();
      if (gesture) {
        gesture.escape(event);
      } else {
        closeFromController();
      }
    };
    const off = [
      listen(element, "pointerenter", onEnter),
      listen(element, "pointerleave", onLeave),
      listen(element, "focusin", onFocus),
      listen(element, "focusout", onBlur),
      listen(element, "click", onClick),
      listen(element, "keydown", onKeyDown),
    ];
    return () => {
      for (const stop of off) stop();
    };
  }, [element]);

  const withKeys = (node: ReactElement): ReactElement => (
    <TooltipShortcutContext.Provider value={keys ?? ""}>{node}</TooltipShortcutContext.Provider>
  );
  if (render !== undefined) {
    const part: PartElementProps<PrimitiveState> = {
      ...rest,
      ...(resolvedClassName ? { className: resolvedClassName } : {}),
      ...(style ? { style } : {}),
      ...reactAttributes("button", {
        "data-slot": "tooltip-trigger",
        "aria-labelledby": labelledBy,
        "aria-describedby": describedBy,
        ...(isTriggerOpen ? { "data-open": "" } : {}),
      }),
      ...(children === undefined ? {} : { children }),
      ref: setRef,
    };
    return withKeys(
      renderElement("button", part, render, triggerState(isTriggerOpen)) as ReactElement,
    );
  }
  if (cloneTarget) {
    return withKeys(cloneElement(cloneTarget, {
      "data-slot": "tooltip-trigger",
      ...rest,
      ...(resolvedClassName
        ? { className: joinClassNames(resolvedClassName, cloneTarget.props["className"] as string | undefined) }
        : {}),
      ...(style
        ? { style: { ...(cloneTarget.props["style"] as CSSProperties | undefined), ...style } }
        : {}),
      ref: setRef,
    }));
  }
  return withKeys(
    <button {...rest} data-slot="tooltip-trigger" type="button" className={resolvedClassName} style={style} ref={setRef}>
      {children}
    </button>,
  );
}
TooltipTrigger.displayName = "TooltipTrigger";

/** The props the bubble is mounted with, from TooltipContent or the root's `content`. */
interface BubbleProps extends PopupPlacementProps {
  readonly root: TooltipRoot;
  readonly content: ReactNode;
  readonly anchor?: TooltipProps["anchor"];
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly placement?: Placement | undefined;
  readonly offset?: PopupPlacementProps["offset"] | undefined;
  readonly attrs?: Record<string, unknown> | undefined;
}

/** Mounts the core tooltip with the root's state and one bubble's content. */
function TooltipBubble(props: BubbleProps): ReactElement {
  const { root, content, anchor: contentAnchor, className, style, attrs } = props;
  const [bubble, setBubble] = useState<HTMLElement | null>(null);
  const explicit = contentAnchor ?? root.anchor;
  const anchor = explicit ?? (() => {
    const current = root.anchorElement ?? undefined;
    return typeof current === "function" ? current() : current;
  });
  const textual =
    content === null ||
    content === undefined ||
    typeof content === "boolean" ||
    typeof content === "string" ||
    typeof content === "number" ||
    typeof content === "bigint";
  const placement = pickPlacement(root.placement, props);
  const gestures = root.gestures;

  useLayoutEffect(() => {
    if (!bubble) {
      return;
    }
    gestures.setBubble(bubble);
    const offEnter = listen(bubble, "pointerenter", (event) => gestures.enterBubble(event));
    const offLeave = listen(bubble, "pointerleave", (event) => gestures.leaveBubble(event));
    return () => {
      gestures.setBubble(null);
      offEnter();
      offLeave();
    };
  }, [bubble, gestures]);

  return (
    <TooltipSurface
      controller={root.surfaceController}
      id={root.panelId}
      open={root.open}
      disabled={root.disabled}
      toggleable={root.toggleable}
      label={textual ? nodeText(content) : ""}
      delayDuration={root.delayDuration}
      closeDelay={root.closeDelay}
      {...placement}
      className={className}
      style={style}
      {...attrs}
      ref={setBubble}
      anchor={anchor}
      arrow={root.arrow}
      onOpenChange={root.request}
      children={textual ? [] : content}
      {...(root.schedule ? { schedule: root.schedule } : {})}
    />
  );
}

/** The bubble. Text children are its label; JSX children render inside it. */
export function TooltipContent<TPayload = unknown>(
  props: TooltipContentProps<TPayload>,
): ReactElement {
  const root = useTooltipRoot("TooltipContent");
  const { children, anchor, className, style, ...rest } = props;
  const content =
    typeof children === "function"
      ? children({ payload: root.payload as TPayload | undefined })
      : children;
  const state: TooltipContentState = { open: root.open, state: root.open ? "open" : "closed" };
  return (
    <TooltipBubble
      {...pickPlacement(rest)}
      root={root}
      content={content}
      anchor={anchor}
      className={resolveClassName(className, state)}
      style={style}
      attrs={pickDOMAttrs(rest)}
    />
  );
}
TooltipContent.displayName = "TooltipContent";

export function TooltipArrow(props: TooltipArrowProps): ReactElement {
  const root = useContext(TooltipContext);
  return (
    <div
      data-slot="arrow"
      {...props}
      ref={(el) => {
        root?.registerArrow(el);
        assignRef(props.ref, el);
      }}
    />
  );
}
TooltipArrow.displayName = "TooltipArrow";

export function TooltipShortcut(props: TooltipShortcutProps): ReactElement {
  const { children, ...rest } = props;
  const keys = useContext(TooltipShortcutContext);
  const { text } = useShortcutHint(keys);
  return (
    <span aria-hidden="true" data-slot="tooltip-shortcut" {...rest}>
      {children ?? text}
    </span>
  );
}
TooltipShortcut.displayName = "TooltipShortcut";

// ---------------------------------------------------------------------------
// The root
// ---------------------------------------------------------------------------

const IMPERATIVE: HoverPopupChangeDetails = { reason: "imperative" };

export function Tooltip<TPayload = unknown>(props: TooltipProps<TPayload>): ReactElement {
  const {
    children,
    content,
    open: controlledOpen,
    defaultOpen = false,
    delayDuration = 400,
    closeDelay = 100,
    closeOnPress = true,
    type,
    anchor: explicitAnchor,
    controller: sharedController,
    onOpenChange,
    onPayloadChange,
    schedule,
    disabled = false,
    toggleable = false,
    shortcut,
  } = props;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const requestedOpen = controlledOpen ?? uncontrolledOpen;
  // A disabled tooltip is closed whatever its state says; the state is kept, so
  // lifting `disabled` does not reopen it.
  const open = requestedOpen && disabled !== true;
  const [anchorElement, setAnchorElement] = useState<HTMLElement | null>(null);
  const [ctrlAnchor, setCtrlAnchor] = useState<PositionAnchor | null>(() =>
    sharedController?._getState().anchor ?? null,
  );
  const [payload, setPayload] = useState<TPayload | undefined>(
    () => sharedController?._getState().payload,
  );
  const panelId = "ui-tooltip-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [surfaceController] = useState(createTooltipSurfaceController);
  const effectiveAnchor = ctrlAnchor ?? anchorElement;
  const arrowRef = useRef<HTMLElement | null>(null);
  // Every trigger's payload, and the trigger the bubble is anchored to now.
  const triggerPayloads = useRef(new WeakMap<HTMLElement, unknown>());
  const activeTrigger = useRef<HTMLElement | null>(null);

  const request = (next: boolean, details: HoverPopupChangeDetails = IMPERATIVE): void => {
    let canceled = false;
    onOpenChange?.(next, {
      cancel: () => {
        canceled = true;
      },
      reason: details.reason,
      event: details.event,
    });
    if (canceled) {
      return;
    }
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    sharedController?._setState({ open: next, payload, anchor: effectiveAnchor });
    if (!next) {
      sharedController?._resolve("dismiss");
    }
  };
  // Disabling an open tooltip closes it, and reports the close once.
  useEffect(() => {
    if (disabled === true && requestedOpen) {
      request(false);
    }
  }, [disabled]);
  // The first trigger anchors the bubble until another one opens it.
  const registerAnchor = useCallback((element: HTMLElement) => {
    setAnchorElement((previous) => previous ?? element);
  }, []);
  const unregisterAnchor = useCallback((element: HTMLElement) => {
    setAnchorElement((previous) => (previous === element ? null : previous));
  }, []);
  const registerArrow = useCallback((element: HTMLElement | null) => {
    arrowRef.current = element;
  }, []);
  const arrow = useCallback(() => arrowRef.current ?? undefined, []);
  const setTriggerPayload = useCallback((element: HTMLElement, value: unknown) => {
    if (triggerPayloads.current.get(element) === value) {
      return;
    }
    triggerPayloads.current.set(element, value);
    if (activeTrigger.current === element) {
      setPayload(value as TPayload | undefined);
    }
  }, []);

  const latestRef = useRef({ open, payload, effectiveAnchor });
  latestRef.current = { open, payload, effectiveAnchor };
  // A gesture moved the bubble to another trigger. An open bubble reports that
  // trigger's payload, with the event that moved it.
  const moveTo = (trigger: HTMLElement, event: Event): void => {
    const previous = activeTrigger.current;
    if (previous === trigger) {
      return;
    }
    activeTrigger.current = trigger;
    const next = triggerPayloads.current.get(trigger) as TPayload | undefined;
    setPayload(next);
    if (previous !== null && latestRef.current.open) {
      onPayloadChange?.(next, { reason: reasonOf(event), event });
    }
  };

  const hostRef = useRef<GestureHost>(null as unknown as GestureHost);
  hostRef.current = {
    surface: gestureSurface(surfaceController),
    closeOnPress,
    toggleable,
    activate: (trigger, event) => {
      setAnchorElement((previous) => (previous === trigger ? previous : trigger));
      moveTo(trigger, event);
    },
  };
  const [gestures] = useState(() => createTooltipGestures(() => hostRef.current));
  useEffect(() => () => gestures.dispose(), [gestures]);

  useLayoutEffect(() => {
    if (sharedController) {
      publishShortcut(sharedController, shortcut);
    }
  }, [sharedController, shortcut]);

  useEffect(() => {
    if (!sharedController) return;
    return sharedController._attach({
      open: (options) => {
        const optionAnchor = options?.anchor ?? null;
        if (optionAnchor !== null) {
          setCtrlAnchor(optionAnchor);
        }
        if (options && "payload" in options) {
          setPayload(options.payload);
        }
        const nextAnchor = optionAnchor ?? latestRef.current.effectiveAnchor;
        const nextPayload =
          options && "payload" in options ? options.payload : latestRef.current.payload;
        sharedController._setState({
          open: latestRef.current.open,
          payload: nextPayload,
          anchor: nextAnchor,
        });
        surfaceController.show();
      },
      close: () => {
        surfaceController.hide();
      },
      toggle: (options) => {
        if (latestRef.current.open) {
          surfaceController.hide();
        } else {
          const optionAnchor = options?.anchor ?? null;
          if (optionAnchor !== null) {
            setCtrlAnchor(optionAnchor);
          }
          if (options && "payload" in options) {
            setPayload(options.payload);
          }
          surfaceController.show();
        }
      },
    });
  }, [sharedController, surfaceController]);

  const resolvedPlacement = useMemo(
    () => pickPlacement(props),
    [
      props.placement,
      props.offset,
      props.side,
      props.align,
      props.alignOffset,
      props.padding,
      props.boundary,
    ],
  );
  const root = useMemo<TooltipRoot>(
    () => ({
      open,
      panelId,
      anchorElement: effectiveAnchor,
      anchor: explicitAnchor,
      payload,
      delayDuration,
      closeDelay,
      schedule,
      type,
      shortcut,
      disabled,
      toggleable,
      placement: resolvedPlacement,
      surfaceController,
      gestures,
      request,
      registerAnchor,
      unregisterAnchor,
      registerArrow,
      arrow,
      setTriggerPayload,
    }),
    [
      open,
      panelId,
      effectiveAnchor,
      explicitAnchor,
      payload,
      delayDuration,
      closeDelay,
      schedule,
      type,
      shortcut,
      disabled,
      toggleable,
      resolvedPlacement,
      surfaceController,
      gestures,
      request,
      registerAnchor,
      unregisterAnchor,
      registerArrow,
      arrow,
      setTriggerPayload,
    ],
  );

  return (
    <TooltipContext.Provider value={root}>
      <TooltipShortcutContext.Provider value={shortcut ?? ""}>
        {children}
        {content === undefined ? null : <TooltipBubble root={root} content={content} />}
      </TooltipShortcutContext.Provider>
    </TooltipContext.Provider>
  );
}
Tooltip.displayName = "Tooltip";

// The compatibility names for this entry.
export * from "./compat/tooltip";
