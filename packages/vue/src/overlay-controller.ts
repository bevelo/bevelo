// The Vue side of core's overlay controller: a component connects its overlay
// with `useOverlayController`, and a host element anywhere becomes a trigger of
// that overlay with `v-overlay-trigger`.
//
// @stable — follows semver.

import { onBeforeUnmount, shallowRef, toRaw } from "vue";
import type { ObjectDirective, PropType, ShallowRef } from "vue";
import { bindOverlayTrigger, connectOverlay, createOverlayController } from "@bevelo/core";
import type {
  OverlayConnection,
  OverlayController,
  OverlayTriggerBinding,
  OverlayTriggerOptions,
  PositionAnchor,
} from "@bevelo/core";

export { createOverlayController };
export type { OverlayController, OverlayTriggerOptions };

/** The `controller` prop every overlay declares. */
export const controllerProp = {
  type: Object as PropType<OverlayController<unknown, unknown>>,
  required: false,
} as const;

/** What an overlay's content slot receives. */
export interface OverlaySlotProps<TPayload = unknown, TReturn = unknown> {
  /** The payload the controller's last open carried. */
  readonly payload: TPayload | undefined;
  /** Closes the overlay; the value settles the controller's pending `open()`. */
  readonly close: (returnValue?: TReturn) => void;
}

/** A component's connection, with its payload and anchor as refs. */
export interface VueOverlay {
  readonly connection: OverlayConnection<unknown, unknown>;
  readonly payload: ShallowRef<unknown>;
  readonly anchor: ShallowRef<PositionAnchor | null>;
  /** Wraps the options getter so every open change reaches the controller. */
  readonly bind: (options: () => Record<string, unknown>) => () => Record<string, unknown>;
  readonly slotProps: () => OverlaySlotProps;
}

/**
 * Connects a component's overlay to its `controller` prop. `request` asks the
 * primitive to open or close; `payloadChanged` reports a new payload.
 */
export function useOverlayController(
  given: OverlayController<unknown, unknown> | undefined,
  host: {
    readonly isOpen: () => boolean;
    readonly request: (open: boolean, reason: string) => void;
    readonly payloadChanged?: ((payload: unknown) => void) | undefined;
  },
): VueOverlay {
  const controller = given === undefined ? undefined : toRaw(given);
  const payload = shallowRef<unknown>(controller?._getState().payload);
  const anchor = shallowRef<PositionAnchor | null>(controller?._getState().anchor ?? null);
  const connection = connectOverlay(controller, {
    isOpen: host.isOpen,
    request: host.request,
    payloadChanged: (next) => {
      payload.value = next;
      host.payloadChanged?.(next);
    },
    anchorChanged: (next) => {
      anchor.value = next;
    },
  });
  onBeforeUnmount(() => connection.disconnect());
  return {
    connection,
    payload,
    anchor,
    bind: (options) => () => {
      const given = options();
      const report = given["onOpenChange"] as ((open: boolean, detail?: unknown) => void) | undefined;
      return {
        ...given,
        onOpenChange: (open: boolean, detail?: unknown) => {
          report?.(open, detail);
          connection.report(open, reasonOf(detail));
        },
      };
    },
    slotProps: () => ({ payload: payload.value, close: (returnValue) => connection.close(returnValue) }),
  };
}

/** A primitive's second `onOpenChange` argument is a details object or a reason string. */
function reasonOf(detail: unknown): string | undefined {
  if (typeof detail === "string") return detail;
  if (typeof detail === "object" && detail !== null && "reason" in detail) {
    const reason = (detail as { reason?: unknown }).reason;
    return typeof reason === "string" ? reason : undefined;
  }
  return undefined;
}

const triggers = new WeakMap<HTMLElement, OverlayTriggerBinding>();

/**
 * Makes an element a trigger of a controller's overlay:
 * `<button v-overlay-trigger="{ controller, payload }">`. Add `mode: "hover"`
 * for a tooltip.
 */
export const vOverlayTrigger: ObjectDirective<HTMLElement, OverlayTriggerOptions<unknown>> = {
  mounted(element, binding) {
    triggers.set(element, bindOverlayTrigger(element, binding.value));
  },
  updated(element, binding) {
    triggers.get(element)?.update(binding.value);
  },
  beforeUnmount(element) {
    triggers.get(element)?.destroy();
    triggers.delete(element);
  },
};
