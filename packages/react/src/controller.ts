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
 * Creating one with `createController<Api>()` is the same call the UI SDK's
 * `createToggleGroupController()` and friends make, so a host moves between the
 * two without learning a second shape.
 *
 * @experimental — the shape may change in any minor release; it becomes @stable
 * when a component ships on it.
 */
import { useLayoutEffect } from "react";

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
 * A missing controller costs nothing: the hook still runs, so the hook order does
 * not depend on whether the host passed one.
 */
export function useControllerAttach<Api extends object>(
  controller: Controller<Api> | undefined,
  api: Api,
): void {
  useLayoutEffect(() => {
    if (controller === undefined) {
      return;
    }
    controller[ATTACH](api);
    return () => {
      controller[ATTACH](null);
    };
  }, [controller, api]);
}
