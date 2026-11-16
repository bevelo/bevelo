// Mounting a component for a test, and the small DOM queries every test writes.
//
// Two decisions shape this module:
// 1. The container is an implementation detail. mount() appends the component
//    to a fresh div (or the caller's container) but exposes the component's own
//    root element, so assertions and checkAria see the component's DOM and not
//    the scaffolding around it.
// 2. Events are dispatched, not simulated. press() sends a keydown to the
//    focused element — the path components actually own — and returns the
//    event so a test can assert whether the component claimed it. A synthetic
//    keyup would be a second activation path the toolkit cannot predict.
//
// @stable — follows semver.

import { flush as flushEffects } from "@ui-kit/core";
import { accessibleName, accessibleRole } from "./aria";

export interface MountOptions {
  /** Where the component is appended. Defaults to a fresh div in document.body. */
  readonly container?: HTMLElement;
}

/** The part of a component instance mount() relies on. */
export interface MountableInstance<Props extends object, Api> {
  readonly element: HTMLElement;
  readonly api: Api;
  update(next: Props): void;
  dispose(): void;
}

/** A mounted component plus the queries a test needs. */
export interface Mounted<
  Props extends object,
  Instance extends MountableInstance<Props, unknown>,
> {
  /** The component's own root element. Queries and events are scoped to it. */
  readonly root: HTMLElement;
  /** The component instance, for tests that need more than the DOM. */
  readonly instance: Instance;
  /** The component's imperative surface. */
  readonly api: Instance["api"];
  /** Replaces props and settles the render before returning. */
  update(props: Props): void;
  /** Runs pending reactive effects. Call after an interaction. */
  flush(): void;
  /** Disposes the instance and removes the component (and the wrapper mount
   * created, if any). Idempotent. */
  dispose(): void;
  /** The first descendant (or the root) matching a selector. */
  query(selector: string): HTMLElement | null;
  /** Every descendant (or the root) matching a selector. */
  queryAll(selector: string): HTMLElement[];
  /** The element with this accessible role, optionally with this accessible name. */
  get(role: string, name?: string): HTMLElement;
  /** Dispatches keydown to the focused element (or a named one) and returns it. */
  press(key: string, target?: Element | string): KeyboardEvent;
  /** Clicks the root, or a named element inside it. */
  click(target?: Element | string): void;
  /** The root's serialised markup, for snapshotting a whole component. */
  html(): string;
}

function describeAvailable(elements: readonly HTMLElement[], withNames: boolean): string {
  if (elements.length === 0) {
    return "none";
  }
  return elements
    .map((element) => {
      const role = accessibleRole(element) ?? "none";
      return withNames ? `${role} "${accessibleName(element)}"` : role;
    })
    .join(", ");
}

/**
 * Creates a component, appends it to a container, settles the first render and
 * returns queries scoped to the component's root.
 *
 * The wrapper div is removed by dispose(); a caller-provided container is left
 * in place, because the test owns it.
 */
export function mount<
  Props extends object,
  Instance extends MountableInstance<Props, unknown>,
>(
  factory: (props?: Props) => Instance,
  // Props is inferred from the factory, not from the initial props argument:
  // otherwise a mount() with two of five props would narrow update() to those
  // two and reject a later update that supplies the rest.
  props?: NoInfer<Props>,
  options: MountOptions = {},
): Mounted<Props, Instance> {
  const container = options.container ?? document.createElement("div");
  const ownsContainer = options.container === undefined;
  if (ownsContainer) {
    document.body.append(container);
  }

  const instance = factory(props);
  const root = instance.element;
  container.append(root);
  flushEffects();

  let disposed = false;
  const guard = (action: string): void => {
    if (disposed) {
      throw new Error(`mount: cannot ${action} after dispose()`);
    }
  };

  const resolve = (target: Element | string | undefined): Element => {
    if (target instanceof Element) {
      return target;
    }
    if (typeof target === "string") {
      const found = root.matches(target) ? root : root.querySelector(target);
      if (!(found instanceof Element)) {
        throw new Error(`mount: no element matches "${target}"`);
      }
      return found;
    }
    const active = document.activeElement;
    if (active instanceof HTMLElement && root.contains(active)) {
      return active;
    }
    return root;
  };

  const mounted: Mounted<Props, Instance> = {
    root,
    instance,
    get api() {
      return instance.api;
    },
    update(next) {
      guard("update()");
      instance.update(next);
      flushEffects();
    },
    flush() {
      flushEffects();
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      instance.dispose();
      root.remove();
      if (ownsContainer) {
        container.remove();
      }
    },
    query(selector) {
      const found = root.querySelector(selector);
      return found instanceof HTMLElement ? found : null;
    },
    queryAll(selector) {
      return [...root.querySelectorAll(selector)].filter(
        (element): element is HTMLElement => element instanceof HTMLElement,
      );
    },
    get(role, name) {
      const candidates = [root, ...root.querySelectorAll("*")].filter(
        (element): element is HTMLElement =>
          element instanceof HTMLElement && accessibleRole(element) === role,
      );
      if (candidates.length === 0) {
        const roles = new Set(
          [root, ...root.querySelectorAll("*")]
            .map((element) => accessibleRole(element))
            .filter((value): value is string => value !== undefined),
        );
        throw new Error(
          `mount.get: no element has role "${role}". Roles present: ${
            roles.size === 0 ? "none" : [...roles].join(", ")
          }`,
        );
      }
      if (name === undefined) {
        const [first] = candidates;
        if (first === undefined) {
          throw new Error(`mount.get: no element has role "${role}"`);
        }
        return first;
      }
      const named = candidates.find((element) => accessibleName(element) === name);
      if (named === undefined) {
        throw new Error(
          `mount.get: no "${role}" named "${name}". Available: ${describeAvailable(candidates, true)}`,
        );
      }
      return named;
    },
    press(key, target) {
      guard("press()");
      const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        composed: true,
      });
      resolve(target).dispatchEvent(event);
      return event;
    },
    click(target) {
      guard("click()");
      const element = resolve(target);
      if (!(element instanceof HTMLElement)) {
        throw new Error("mount.click: the target is not an HTML element");
      }
      element.click();
    },
    html() {
      return root.outerHTML;
    },
  };

  return mounted;
}
