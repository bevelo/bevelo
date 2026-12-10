// Core's overlay controller on a strict overlay element. Assigning
// `element.controller` connects it: `controller.open({ payload, anchor })`
// opens the element, `element.payload` holds the payload, a
// `bevelo-payload-change` event reports a new one, and the element's own open
// changes settle the pending `open()`. A `<bevelo-*-close value="...">` inside
// it closes with that value.
//
// @stable — follows semver.

import { connectOverlay } from "@bevelo/core";
import type { OverlayConnection, OverlayController } from "@bevelo/core";

interface OverlayElementApi {
  isOpen(): boolean;
}

type OverlayElement<Api extends OverlayElementApi = OverlayElementApi> = HTMLElement & {
  readonly instance: { readonly api: Api } | undefined;
  anchor?: unknown;
};

/** How an element asks its primitive to open or close. */
export type OverlayRequest<Api> = (api: Api, open: boolean, reason: string) => void;

interface Connected {
  controller: OverlayController<unknown, unknown> | undefined;
  connection: OverlayConnection<unknown, unknown> | undefined;
  payload: unknown;
  stop: (() => void) | undefined;
}

const state = new WeakMap<HTMLElement, Connected>();

function entry(host: HTMLElement): Connected {
  let found = state.get(host);
  if (found === undefined) {
    found = { controller: undefined, connection: undefined, payload: undefined, stop: undefined };
    state.set(host, found);
  }
  return found;
}

/** The open value and reason a `bevelo-open-change` detail carries: `open`, or `[open, reason]`. */
function readChange(detail: unknown): readonly [boolean, string | undefined] {
  if (Array.isArray(detail)) {
    const reason = detail[1];
    return [detail[0] === true, typeof reason === "string" ? reason : undefined];
  }
  return [detail === true, undefined];
}

function disconnect(host: HTMLElement): void {
  const current = entry(host);
  current.stop?.();
  current.stop = undefined;
  current.connection?.disconnect();
  current.connection = undefined;
}

function connect<Api>(host: OverlayElement<Api & OverlayElementApi>, request: OverlayRequest<Api>, anchored: boolean): void {
  disconnect(host);
  const current = entry(host);
  const api = host.instance?.api;
  if (api === undefined) return;
  current.payload = current.controller?._getState().payload;
  const connection = connectOverlay(current.controller, {
    isOpen: () => api.isOpen(),
    request: (open, reason) => request(api, open, reason),
    payloadChanged: (payload) => {
      current.payload = payload;
      host.dispatchEvent(new CustomEvent("bevelo-payload-change", { bubbles: true, detail: payload }));
    },
    anchorChanged: (anchor) => {
      if (anchored && anchor !== null) host.anchor = () => anchor;
    },
  });
  const onChange = (event: Event): void => {
    const [open, reason] = readChange((event as CustomEvent<unknown>).detail);
    connection.report(open, reason);
  };
  host.addEventListener("bevelo-open-change", onChange);
  current.connection = connection;
  current.stop = () => host.removeEventListener("bevelo-open-change", onChange);
  connection.attach();
}

/** What `overlayController` returns: the element definition's `bind`, and the properties to install on its class. */
export interface OverlayControllerSupport<Api = unknown> {
  /** Connects an assigned controller once the element renders; disconnects when it leaves. */
  readonly bind: (host: HTMLElement) => () => void;
  /** Gives the element class `controller` and `payload` properties. */
  readonly install: (element: CustomElementConstructor & { new (): OverlayElement<Api & OverlayElementApi> }) => void;
}

/**
 * The controller support for one overlay element. The custom-element registry
 * reads lifecycle callbacks once, at definition, so connecting rides the
 * strict element's own `bind` hook rather than a patched callback. `anchored`
 * overlays (popover, tooltip) move to the anchor an open names.
 */
export function overlayController<Api>(request: OverlayRequest<Api>, anchored = false): OverlayControllerSupport<Api> {
  return {
    bind(host) {
      if (entry(host).controller !== undefined) connect(host as OverlayElement<Api & OverlayElementApi>, request, anchored);
      return () => disconnect(host);
    },
    install(element) {
      defineProperties<Api>(element.prototype as object, request, anchored);
    },
  };
}

function defineProperties<Api>(prototype: object, request: OverlayRequest<Api>, anchored: boolean): void {
  Object.defineProperty(prototype, "controller", {
    configurable: true,
    get(this: OverlayElement<Api & OverlayElementApi>): OverlayController<unknown, unknown> | undefined {
      return entry(this).controller;
    },
    set(this: OverlayElement<Api & OverlayElementApi>, value: OverlayController<unknown, unknown> | undefined): void {
      entry(this).controller = value;
      if (this.instance === undefined) return;
      if (value === undefined) disconnect(this);
      else connect(this, request, anchored);
    },
  });
  Object.defineProperty(prototype, "payload", {
    configurable: true,
    get(this: OverlayElement): unknown {
      return entry(this).payload;
    },
  });
}

/** Closes a controlled overlay with a value; false when the element has no controller to settle. */
export function closeOverlayWithValue(host: HTMLElement, value: string): boolean {
  const connection = state.get(host)?.connection;
  if (connection === undefined) return false;
  connection.close(value === "" ? undefined : value, "close-press");
  return true;
}

/** The properties `withOverlayController` adds, for an element's type. */
export interface OverlayControllerProperties {
  /** Opens the element from anywhere, with a payload; `open()` resolves with the value it closed with. */
  controller: OverlayController<any, any> | undefined;
  /** The payload the controller's last open carried. */
  readonly payload: unknown;
}
