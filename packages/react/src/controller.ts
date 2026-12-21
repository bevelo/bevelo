/**
 * A controller: the imperative half of a component, held by the host.
 *
 * `ref` hands a host the DOM element and nothing else. The methods a component
 * offers beyond its props (scroll to an index, reorder, move focus) are reached
 * through a controller the host creates and passes as the `controller` prop. The
 * component attaches its live api to the controller when it mounts and detaches it
 * when it unmounts; a call made while nothing is attached throws, because there is
 * no instance to act on. A non-function property of the attached api (a getter
 * such as `value`) reads through as its current value.
 *
 * Internal: not exported from any public subpath.
 */
import { useLayoutEffect } from "react";

const ATTACH = Symbol("controller.attach");
const ATTACHED = Symbol("controller.attached");

export type Controller<Api extends object> = Api & {
  readonly [ATTACH]: (api: Api | null) => void;
};

/** A controller whose methods are the component's api, once one is attached. */
export function createController<Api extends object>(): Controller<Api> {
  let current: Api | null = null;
  return new Proxy({} as Controller<Api>, {
    get(_target, key) {
      if (key === ATTACHED) {
        return current !== null;
      }
      if (key === ATTACH) {
        return (api: Api | null) => {
          current = api;
        };
      }
      if (
        typeof key === "symbol" ||
        key === "then" ||
        key === "toJSON" ||
        key === "$$typeof" ||
        key === "nodeType"
      ) {
        return undefined;
      }
      if (key === "toString" || key === "valueOf") {
        return () => (current === null ? "[Controller]" : String(current));
      }
      if (current !== null) {
        const value: unknown = Reflect.get(current, key);
        if (typeof value !== "function") {
          return value;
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

/** Whether a component currently has its api attached to the controller. */
export function isAttached<Api extends object>(controller: Controller<Api>): boolean {
  return (controller as unknown as Record<symbol, unknown>)[ATTACHED] === true;
}

/**
 * Attaches a component's api to the host's controller for as long as it is mounted.
 * A missing controller costs nothing: the hook still runs, so the hook order does
 * not depend on whether the host passed one.
 */
export function useControllerAttach<Api extends object>(
  controller: Controller<Api> | undefined,
  api: Api,
): void {
  useLayoutEffect(() => {
    controller?.[ATTACH](api);
  }, [controller, api]);
  useLayoutEffect(() => {
    if (controller === undefined) return;
    return () => {
      controller[ATTACH](null);
    };
  }, [controller]);
}
