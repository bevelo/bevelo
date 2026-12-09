// The Svelte side of core's overlay controller: a component connects its
// overlay with `useOverlay`, and a host element anywhere becomes a trigger of
// that overlay with `use:overlayTrigger={{ controller, payload }}`.
//
// @stable — follows semver.

import { onDestroy } from "svelte";
import { bindOverlayTrigger, connectOverlay, createOverlayController } from "@bevelo/core";
import type { OverlayConnection, OverlayController, OverlayHost, OverlayTriggerOptions, PositionAnchor } from "@bevelo/core";

export { createOverlayController };
export type { OverlayController, OverlayTriggerOptions };

/** What an overlay's `children` snippet receives. */
export interface OverlaySnippetProps<TPayload = unknown, TReturn = unknown> {
  /** The payload the controller's last open carried. */
  readonly payload: TPayload | undefined;
  /** Closes the overlay; the value settles the controller's pending `open()`. */
  readonly close: (returnValue?: TReturn) => void;
}

/** A component's connection, with its payload and anchor as reactive reads. */
export interface SvelteOverlay {
  readonly connection: OverlayConnection<unknown, unknown>;
  readonly payload: unknown;
  readonly anchor: PositionAnchor | null;
  readonly scope: OverlaySnippetProps;
}

/**
 * Connects a component's overlay to its `controller` prop. Call
 * `connection.attach()` once the primitive exists, and report every open
 * change through `connection.report`.
 */
export function useOverlay(
  controller: OverlayController<unknown, unknown> | undefined,
  host: OverlayHost<unknown>,
): SvelteOverlay {
  let payload = $state.raw<unknown>(controller?._getState().payload);
  let anchor = $state.raw<PositionAnchor | null>(controller?._getState().anchor ?? null);
  const connection = connectOverlay(controller, {
    isOpen: host.isOpen,
    request: host.request,
    payloadChanged: (next) => {
      payload = next;
      host.payloadChanged?.(next);
    },
    anchorChanged: (next) => {
      anchor = next;
    },
  });
  onDestroy(() => connection.disconnect());
  const close = (returnValue?: unknown): void => connection.close(returnValue);
  return {
    connection,
    get payload() {
      return payload;
    },
    get anchor() {
      return anchor;
    },
    get scope() {
      return { payload, close };
    },
  };
}

/** Makes an element a trigger of a controller's overlay. Add `mode: "hover"` for a tooltip. */
export function overlayTrigger(
  node: HTMLElement,
  options: OverlayTriggerOptions<unknown>,
): { update(options: OverlayTriggerOptions<unknown>): void; destroy(): void } {
  return bindOverlayTrigger(node, options);
}
