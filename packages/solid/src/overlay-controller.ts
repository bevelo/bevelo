// The Solid side of core's overlay controller: a component connects its
// overlay with `useOverlay`, and a host element anywhere becomes a trigger of
// that overlay with `use:overlayTrigger={{ controller, payload }}` (or
// `ref={(el) => overlayTrigger(el, () => options)}`).
//
// @stable — follows semver.

import { createEffect, createSignal, onCleanup } from "solid-js";
import type { Accessor, JSX } from "solid-js";
import { bindOverlayTrigger, connectOverlay, createOverlayController } from "@bevelo/core";
import type { OverlayConnection, OverlayController, OverlayHost, OverlayTriggerOptions, PositionAnchor } from "@bevelo/core";

export { createOverlayController };
export type { OverlayController, OverlayTriggerOptions };

/** What an overlay's children function receives. */
export interface OverlayScope<TPayload = unknown, TReturn = unknown> {
  /** The payload the controller's last open carried. */
  readonly payload: TPayload | undefined;
  /** Closes the overlay; the value settles the controller's pending `open()`. */
  readonly close: (returnValue?: TReturn) => void;
}

/** Overlay content: Solid nodes, or a function of the overlay's scope. */
export type OverlayChildren<Extra = never> = JSX.Element | Extra | ((scope: OverlayScope) => JSX.Element);

/** A component's connection, with its payload and anchor as signals. */
export interface SolidOverlay {
  readonly connection: OverlayConnection<unknown, unknown>;
  readonly payload: Accessor<unknown>;
  readonly anchor: Accessor<PositionAnchor | null>;
  readonly scope: Accessor<OverlayScope>;
}

/**
 * Connects a component's overlay to its `controller` prop. Call
 * `connection.attach()` once the primitive exists, and report every open
 * change through `connection.report`.
 */
export function useOverlay(
  controller: OverlayController<unknown, unknown> | undefined,
  host: OverlayHost<unknown>,
): SolidOverlay {
  const [payload, setPayload] = createSignal<unknown>(controller?._getState().payload, { equals: false });
  const [anchor, setAnchor] = createSignal<PositionAnchor | null>(controller?._getState().anchor ?? null);
  const connection = connectOverlay(controller, {
    isOpen: host.isOpen,
    request: host.request,
    payloadChanged: (next) => {
      setPayload(() => next);
      host.payloadChanged?.(next);
    },
    anchorChanged: (next) => setAnchor(() => next),
  });
  onCleanup(() => connection.disconnect());
  const close = (returnValue?: unknown): void => connection.close(returnValue);
  return { connection, payload, anchor, scope: () => ({ payload: payload(), close }) };
}

/**
 * The content to render: a one-argument children function is called with the
 * scope, anything else is the content itself. A zero-argument function is
 * Solid's own lazy child and passes through.
 */
export function overlayContent<T>(children: T | ((scope: OverlayScope) => JSX.Element), scope: OverlayScope): T | JSX.Element {
  return typeof children === "function" && children.length === 1
    ? (children as (scope: OverlayScope) => JSX.Element)(scope)
    : (children as T);
}

/** Makes an element a trigger of a controller's overlay. Add `mode: "hover"` for a tooltip. */
export function overlayTrigger(element: HTMLElement, options: () => OverlayTriggerOptions<unknown>): void {
  const binding = bindOverlayTrigger(element, options());
  createEffect(() => binding.update(options()));
  onCleanup(() => binding.destroy());
}

declare module "solid-js" {
  namespace JSX {
    interface Directives {
      overlayTrigger: OverlayTriggerOptions<unknown>;
    }
  }
}
