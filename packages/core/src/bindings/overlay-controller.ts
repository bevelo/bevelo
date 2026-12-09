// The imperative half of an openable overlay (dialog, drawer, popover,
// tooltip), shared by every adapter.
//
// A host holds an `OverlayController` and opens the overlay from anywhere:
// `open({ payload, anchor })` resolves with why it closed and the value it
// closed with, so a confirm flow reads like a function call. Triggers that live
// outside the component bind to the same controller (`bindOverlayTrigger`), and
// the one overlay follows whichever trigger opened it, carrying that trigger's
// payload into its content.
//
// The controller is a plain store: it holds no framework state. The adapter
// connects its overlay with `connectOverlay`, which owns the payload, the
// anchor and the return value of the close in flight, and the adapter reports
// every open change back through the connection, whoever caused it (Escape, an
// outside press, the host's own `open` value).
//
// Internal module: not a public subpath.

import type { PositionAnchor } from "../engines/positioning";

/** What `open` and `toggle` accept. */
export interface OverlayOpenOptions<TPayload = unknown> {
  /** Data the overlay's content renders; kept until another open replaces it. */
  readonly payload?: TPayload | undefined;
  /** The element, rectangle, point or selector the overlay is positioned against. */
  readonly anchor?: PositionAnchor | null | undefined;
}

/** How an `open()` ended. */
export interface OverlayResult<TReturn = unknown> {
  /** Why it closed: the primitive's reason (`escape-key`, `outside-press`, ...), `imperative`, or `replaced`. */
  readonly reason: string;
  /** The value the overlay was closed with, when it was closed with one. */
  readonly returnValue?: TReturn | undefined;
}

/** What a controller's triggers read. */
export interface OverlayControllerState<TPayload = unknown> {
  readonly open: boolean;
  readonly payload: TPayload | undefined;
  readonly anchor: PositionAnchor | null;
}

/** The verbs a connected overlay answers. */
export interface OverlayHandlers<TPayload = unknown, TReturn = unknown> {
  open(options?: OverlayOpenOptions<TPayload>): void;
  close(returnValue?: TReturn, reason?: string): void;
  toggle(options?: OverlayOpenOptions<TPayload>): void;
}

/**
 * A host's handle on an overlay it opens imperatively. The underscored methods
 * are the adapters' side of the contract.
 */
export interface OverlayController<TPayload = unknown, TReturn = unknown> {
  /** Opens the overlay; resolves when it closes. An open made while another is pending resolves that one with `replaced`. */
  open(options?: OverlayOpenOptions<TPayload>): Promise<OverlayResult<TReturn>>;
  /** Closes the overlay with an optional value for the pending `open()`. */
  close(returnValue?: TReturn, reason?: string): void;
  /** Opens or closes; an open overlay given a new anchor moves to it and stays open. */
  toggle(options?: OverlayOpenOptions<TPayload>): void;
  _attach(handlers: OverlayHandlers<TPayload, TReturn>): () => void;
  _getState(): OverlayControllerState<TPayload>;
  _setState(next: OverlayControllerState<TPayload>): void;
  _subscribe(listener: () => void): () => void;
  _resolve(reason: string, returnValue?: TReturn): void;
}

/** Creates a controller for an overlay's `controller` prop and its detached triggers. */
export function createOverlayController<TPayload = unknown, TReturn = unknown>(): OverlayController<
  TPayload,
  TReturn
> {
  let handlers: OverlayHandlers<TPayload, TReturn> | null = null;
  let queued:
    | { readonly action: "open"; readonly options: OverlayOpenOptions<TPayload> | undefined }
    | { readonly action: "close"; readonly returnValue: TReturn | undefined; readonly reason: string }
    | null = null;
  let settle: ((result: OverlayResult<TReturn>) => void) | null = null;
  let state: OverlayControllerState<TPayload> = { open: false, payload: undefined, anchor: null };
  const listeners = new Set<() => void>();

  const resolve = (reason: string, returnValue?: TReturn): void => {
    const done = settle;
    if (done === null) return;
    settle = null;
    done(returnValue === undefined ? { reason } : { reason, returnValue });
  };

  return {
    open(options) {
      resolve("replaced");
      state = {
        open: true,
        payload: options !== undefined && "payload" in options ? options.payload : state.payload,
        anchor: options?.anchor ?? state.anchor,
      };
      for (const listener of Array.from(listeners)) listener();
      const result = new Promise<OverlayResult<TReturn>>((done) => {
        settle = done;
      });
      if (handlers === null) queued = { action: "open", options };
      else handlers.open(options);
      return result;
    },
    close(returnValue, reason = "imperative") {
      if (handlers !== null) {
        handlers.close(returnValue, reason);
        return;
      }
      queued = { action: "close", returnValue, reason };
      resolve(reason, returnValue);
    },
    toggle(options) {
      handlers?.toggle(options);
    },
    _attach(next) {
      handlers = next;
      const waiting = queued;
      queued = null;
      if (waiting?.action === "open") next.open(waiting.options);
      else if (waiting?.action === "close") next.close(waiting.returnValue, waiting.reason);
      return () => {
        if (handlers === next) handlers = null;
      };
    },
    _getState() {
      return state;
    },
    _setState(next) {
      if (state.open === next.open && Object.is(state.payload, next.payload) && state.anchor === next.anchor) {
        return;
      }
      state = next;
      for (const listener of Array.from(listeners)) listener();
    },
    _subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    _resolve: resolve,
  };
}

/** What an adapter's overlay gives `connectOverlay`. */
export interface OverlayHost<TPayload = unknown> {
  /** Whether the overlay is open now. */
  isOpen(): boolean;
  /** Asks the overlay to open or close; the change comes back through `report`. */
  request(open: boolean, reason: string): void;
  /** The payload the content renders changed. */
  payloadChanged?: ((payload: TPayload | undefined) => void) | undefined;
  /** The element, rectangle, point or selector the panel is positioned against changed. */
  anchorChanged?: ((anchor: PositionAnchor | null) => void) | undefined;
}

/** An adapter's side of a controller. */
export interface OverlayConnection<TPayload = unknown, TReturn = unknown> {
  /** The payload the content renders. */
  payload(): TPayload | undefined;
  /** The anchor the controller's last open named, or null. */
  anchor(): PositionAnchor | null;
  /** Reports an open change, whoever made it; a close settles the pending `open()`. */
  report(open: boolean, reason?: string): void;
  /** Closes with a value, the way a close control inside the content does. */
  close(returnValue?: TReturn, reason?: string): void;
  /** Attaches to the controller once the overlay can answer; an open queued before runs now. */
  attach(): void;
  /** Detaches from the controller. */
  disconnect(): void;
}

/**
 * Connects an overlay to a controller, or to nothing: without one, the
 * connection still carries `close(returnValue)` for the content.
 */
export function connectOverlay<TPayload = unknown, TReturn = unknown>(
  controller: OverlayController<TPayload, TReturn> | undefined,
  host: OverlayHost<TPayload>,
): OverlayConnection<TPayload, TReturn> {
  const initial = controller?._getState();
  let payload = initial?.payload;
  let anchor = initial?.anchor ?? null;
  let closing: { readonly returnValue: TReturn | undefined; readonly reason: string } | null = null;

  const sync = (open: boolean): void => {
    controller?._setState({ open, payload, anchor });
  };
  const take = (options: OverlayOpenOptions<TPayload> | undefined): void => {
    const nextAnchor = options?.anchor ?? anchor;
    if (nextAnchor !== null && nextAnchor !== anchor) {
      anchor = nextAnchor;
      host.anchorChanged?.(anchor);
    }
    if (options !== undefined && "payload" in options && !Object.is(options.payload, payload)) {
      payload = options.payload;
      host.payloadChanged?.(payload);
    }
  };

  const handlers: OverlayHandlers<TPayload, TReturn> = {
    open(options) {
      take(options);
      if (host.isOpen()) {
        sync(true);
        return;
      }
      host.request(true, "imperative");
    },
    close(returnValue, reason = "imperative") {
      if (!host.isOpen()) {
        controller?._resolve(reason, returnValue);
        return;
      }
      closing = { returnValue, reason };
      host.request(false, reason);
    },
    toggle(options) {
      const nextAnchor = options?.anchor ?? null;
      if (host.isOpen() && nextAnchor !== null && nextAnchor !== anchor) {
        take(options);
        sync(true);
        return;
      }
      if (host.isOpen()) handlers.close(undefined, "imperative");
      else handlers.open(options);
    },
  };
  let detach: (() => void) | undefined;

  return {
    payload: () => payload,
    anchor: () => anchor,
    report(open, reason) {
      sync(open);
      if (open) return;
      const pending = closing;
      closing = null;
      controller?._resolve(pending?.reason ?? reason ?? "dismiss", pending?.returnValue);
    },
    close: (returnValue, reason = "close-press") => handlers.close(returnValue, reason),
    attach() {
      detach ??= controller?._attach(handlers);
    },
    disconnect() {
      detach?.();
      detach = undefined;
    },
  };
}

/** How a detached trigger opens its overlay. */
export interface OverlayTriggerOptions<TPayload = unknown> {
  readonly controller: OverlayController<TPayload, unknown>;
  /** Handed to the overlay when this trigger opens it. Left out, the overlay keeps its payload. */
  readonly payload?: TPayload | undefined;
  /**
   * `click` toggles (dialog, drawer, popover) and writes `aria-haspopup` and
   * `aria-expanded`; `hover` opens on pointer enter and focus and closes on
   * leave, blur and Escape (tooltip).
   */
  readonly mode?: "click" | "hover" | undefined;
  /** The `aria-haspopup` value a click trigger carries. Defaults to `dialog`. */
  readonly haspopup?: "dialog" | "true" | "menu" | "listbox" | undefined;
}

/** What `bindOverlayTrigger` returns: the shape of a Svelte action. */
export interface OverlayTriggerBinding<TPayload = unknown> {
  update(options: OverlayTriggerOptions<TPayload>): void;
  destroy(): void;
}

/**
 * Makes a host element a trigger of a controller's overlay: it opens the
 * overlay against itself with its payload, and reflects whether the overlay is
 * open for it in `aria-expanded` and `data-state`.
 */
export function bindOverlayTrigger<TPayload = unknown>(
  element: HTMLElement,
  initial: OverlayTriggerOptions<TPayload>,
): OverlayTriggerBinding<TPayload> {
  let options = initial;
  let unsubscribe = (): void => {};

  const openOptions = (): OverlayOpenOptions<TPayload> =>
    "payload" in options ? { anchor: element, payload: options.payload } : { anchor: element };
  const ownsOverlay = (): boolean => {
    const state = options.controller._getState();
    return state.open && (state.anchor === element || state.anchor === null);
  };
  const paint = (): void => {
    const open = ownsOverlay();
    element.setAttribute("data-state", open ? "open" : "closed");
    if (options.mode === "hover") return;
    element.setAttribute("aria-haspopup", options.haspopup ?? "dialog");
    element.setAttribute("aria-expanded", open ? "true" : "false");
  };
  const watch = (): void => {
    unsubscribe();
    unsubscribe = options.controller._subscribe(paint);
    paint();
  };

  const onClick = (): void => {
    if (options.mode !== "hover") options.controller.toggle(openOptions());
  };
  const onEnter = (): void => {
    if (options.mode === "hover") void options.controller.open(openOptions());
  };
  const onLeave = (): void => {
    if (options.mode === "hover" && options.controller._getState().anchor === element) options.controller.close();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (options.mode === "hover" && event.key === "Escape") onLeave();
  };

  element.addEventListener("click", onClick, true);
  element.addEventListener("pointerenter", onEnter);
  element.addEventListener("focusin", onEnter);
  element.addEventListener("pointerleave", onLeave);
  element.addEventListener("focusout", onLeave);
  element.addEventListener("keydown", onKeyDown);
  watch();

  return {
    update(next) {
      const resubscribe = next.controller !== options.controller;
      options = next;
      if (resubscribe) watch();
      else paint();
    },
    destroy() {
      unsubscribe();
      element.removeEventListener("click", onClick, true);
      element.removeEventListener("pointerenter", onEnter);
      element.removeEventListener("focusin", onEnter);
      element.removeEventListener("pointerleave", onLeave);
      element.removeEventListener("focusout", onLeave);
      element.removeEventListener("keydown", onKeyDown);
      element.removeAttribute("data-state");
      element.removeAttribute("aria-expanded");
      element.removeAttribute("aria-haspopup");
    },
  };
}
