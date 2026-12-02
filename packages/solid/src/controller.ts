/**
 * A controller: the imperative half of a component, held by the host.
 *
 * `ref` hands a host the DOM element and nothing else. The methods a component
 * offers beyond its props (scroll to an index, reorder, move focus) are reached
 * through a controller the host creates and passes as the `controller` prop. The
 * component attaches its live api to the controller when it mounts and detaches it
 * when it unmounts; a call made while nothing is attached throws, because there is
 * no instance to act on.
 *
 * Solid has no layout-effect hook, so the attach is a `createEffect`: it runs
 * after the component's DOM exists, and the cleanup registered inside it detaches
 * when the component is disposed.
 *
 * Internal: not exported from any public subpath.
 */
import { createEffect, onCleanup } from "solid-js";

const ATTACH = Symbol("controller.attach");

export type Controller<Api extends object> = Api & {
  readonly [ATTACH]: (api: Api | null) => void;
};

/** A controller whose methods are the component's api, once one is attached. */
export function createController<Api extends object>(): Controller<Api> {
  let current: Api | null = null;
  return new Proxy({} as Controller<Api>, {
    get(_target, key) {
      if (key === ATTACH) {
        return (api: Api | null) => {
          current = api;
        };
      }
      // A value member (a toolbar's `activeValue`) reads through while mounted;
      // wrapping it in a function would hand the host a function, not the value.
      if (current !== null && key in current) {
        const member = (current as Record<string | symbol, unknown>)[key];
        if (typeof member !== "function") {
          return member;
        }
      }
      return (...args: unknown[]) => {
        if (current === null) {
          throw new Error("controller: the component is not mounted, so there is nothing to act on");
        }
        const method = (current as Record<string | symbol, unknown>)[key];
        if (typeof method !== "function") {
          throw new Error("controller: the component has no method " + String(key));
        }
        return (method as (...values: unknown[]) => unknown).apply(current, args);
      };
    },
  });
}

/**
 * Attaches a component's api to the host's controller for as long as it is mounted.
 * A missing controller costs nothing: the hook still runs, so the effect order
 * does not depend on whether the host passed one.
 */
export function useControllerAttach<Api extends object>(
  controller: Controller<Api> | undefined,
  api: Api,
): void {
  createEffect(() => {
    if (controller === undefined) {
      return;
    }
    controller[ATTACH](api);
    onCleanup(() => {
      controller[ATTACH](null);
    });
  });
}
