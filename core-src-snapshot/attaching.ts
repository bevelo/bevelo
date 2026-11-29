// The attaching layer: behaviour for markup the host already wrote.
//
// A component owns its DOM: props in, a description tree out. The other half
// of a kit is the opposite case — the host writes the HTML once (a static
// page, server output, a framework's template) and the kit supplies the
// behaviour: roles, ids, state attributes, listeners. The two shapes are kept
// apart on purpose, because making one abstraction serve both is where the
// awkward APIs come from.
//
// Three decisions shape this module:
//
// 1. No rendering. The layer never creates, moves or removes host nodes. It
//    writes attributes (aria-*, data-state) and adds listeners; everything it
//    writes is restored to its previous value on dispose, because the
//    document belongs to the host.
// 2. Roles are a live query, not a snapshot. A definition names the roles it
//    needs ("tab", "tab-panel") and `parts` re-reads `data-<role>` every
//    call, so a host that appends a tab after mount is picked up on the next
//    `update()`.
// 3. The definition owns everything else. It returns a cleanup for its
//    listeners; the layer runs that cleanup on dispose. `context.set` is a
//    convenience for attributes a whole role shares; it remembers the
//    previous value of each one so teardown is exact.
//
// @stable — follows semver.

import type { AnnouncePriority } from "./platform";
import { announce as announceOnPlatform } from "./platform";
import type { Cleanup, ReadonlySignal } from "./signal";
import { atom } from "./signal";

/** Plain props as the host supplies them. The definition reads what it needs
 * (with its own defaults) from `context.props`. */
export type AttachProps = Record<string, unknown>;

/** Where the layer writes. Roles are discovered through `data-<role>`. */
export interface AttachContext {
  /** The current props. Reading it subscribes the caller to the layer's atom;
   * handlers usually want `props.peek()` because they answer one event. */
  readonly props: ReadonlySignal<AttachProps>;
  /** Every element marked `data-<role>`, in document order. Re-read on every
   * call — the host may have added or removed nodes since the last update. */
  parts(role: string): HTMLElement[];
  /** The first element for a role, or undefined when the host rendered none. */
  part(role: string): HTMLElement | undefined;
  /** Announces text through the platform live regions. */
  announce(text: string, options?: { priority?: AnnouncePriority }): void;
  /**
   * Writes attributes on every element of a role and remembers the previous
   * value of each attribute for dispose. `undefined` removes the attribute.
   *
   * The role form is deliberately one call for a whole role: it fits triggers
   * and panels (which are singular) and keeps restoration in one place. A
   * definition whose parts each need different values writes them directly and
   * restores them in the cleanup it returns.
   */
  set(role: string, attrs: Record<string, string | undefined>): void;
}

/**
 * Where a behaviour's attribute writes go.
 *
 * The split the whole kit keeps: committed state is the host's or the view's
 * to render; a bind layer only writes what a gesture is doing right now
 * (`data-*-dragging`, a live offset). On kit-owned DOM those writes can go
 * straight to the element — the component owns it and the next patch rewrites
 * anyway. On host markup they must come back, because the document belongs to
 * the host: `restoringAttrs()` is the sink that remembers and restores.
 */
export interface AttrSink {
  /** Writes one attribute; `undefined` removes it. */
  set(element: Element, name: string, value: string | undefined): void;
  /**
   * Puts every remembered attribute back. The behaviour's bind cleanup calls
   * this before removing listeners when the sink provides it — the attach
   * path's restore hook.
   */
  restore?(): void;
}

/**
 * An `AttrSink` that restores: the first value each element had for each
 * attribute is remembered, and `restore()` puts it back — an attribute the
 * host never set is removed rather than left behind as an empty string.
 *
 * Every attachable that writes per-element attributes during a gesture shares
 * this one implementation; attached-tabs' private copy is the same idea.
 */
export function restoringAttrs(): AttrSink {
  // Keyed by element, then attribute. `null` means "the host had no such
  // attribute", which restores by removal.
  const written = new Map<Element, Map<string, string | null>>();
  return {
    set(element, name, value) {
      let memory = written.get(element);
      if (!memory) {
        memory = new Map();
        written.set(element, memory);
      }
      if (!memory.has(name)) {
        memory.set(name, element.hasAttribute(name) ? element.getAttribute(name) : null);
      }
      if (value === undefined) {
        element.removeAttribute(name);
      } else {
        element.setAttribute(name, value);
      }
    },
    restore() {
      for (const [element, memory] of written) {
        for (const [name, previous] of memory) {
          if (previous === null) {
            element.removeAttribute(name);
          } else {
            element.setAttribute(name, previous);
          }
        }
      }
      written.clear();
    },
  };
}

/** What a behaviour module exports; `attach()` turns it into a handle. */
export interface Attachable<Api = Record<string, never>> {
  /**
   * Wires listeners and initial attributes. Runs once for the instance.
   * Return a cleanup that removes every listener the definition added; the
   * layer calls it on dispose.
   */
  attach(root: HTMLElement, context: AttachContext): Cleanup | void;
  /**
   * Re-applies attributes from the current props and the current host markup.
   * Called once immediately after `attach` (the initial render) and again for
   * every `handle.update`. Must be idempotent: `update()` with an unchanged
   * host is a refresh, not a new instance.
   */
  update?(root: HTMLElement, context: AttachContext): void;
  /**
   * The imperative surface, created once after `attach`. Optional because a
   * definition that only reads props and events has nothing to expose.
   */
  api?(root: HTMLElement, context: AttachContext): Api;
}

export interface AttachOptions {
  /** The host element the behaviour augments. It is not replaced. */
  root: HTMLElement;
  /** Initial props; defaults to an empty record. */
  props?: AttachProps;
}

export interface AttachHandle<Api> {
  /** The element that was attached to. */
  readonly root: HTMLElement;
  /** The definition's api, or an empty object when it declares none. */
  readonly api: Api;
  /**
   * Merges new props over the props in effect (when `next` is given) and runs
   * the definition's update. Called with no argument it refreshes against the
   * current host markup — which is how a tab added after mount is discovered.
   *
   * The layer has no prop schema, so an update carries only what changed and a
   * key set to `undefined` clears it (the definition's own default applies).
   * A host that wants to replace the record passes every prop it wants kept.
   */
  update(next?: AttachProps): void;
  /** Runs the attach cleanup, restores every attribute the layer wrote, and
   * forgets the instance. Idempotent. */
  dispose(): void;
}

/** One attribute write, with the value that was there before it. */
type AttributeMemory = Map<string, string | null>;

/**
 * Attaches a behaviour definition to host markup.
 *
 * The returned handle is the whole lifecycle: `update` re-reads the host,
 * `dispose` puts the document back. Nothing here renders, so the host can
 * change its own markup between updates and keep the behaviour.
 */
export function attach<Api = Record<string, never>>(
  definition: Attachable<Api>,
  options: AttachOptions,
): AttachHandle<Api> {
  const root = options.root;
  const props = atom<AttachProps>({ ...(options.props ?? {}) });
  // Keyed by element, then attribute. `null` means "the host had no such
  // attribute", which restores by removal.
  const written = new Map<Element, AttributeMemory>();
  let cleanup: Cleanup | undefined;
  let disposed = false;

  const parts = (role: string): HTMLElement[] => {
    const marker = `data-${role}`;
    const found = [...root.querySelectorAll<HTMLElement>(`[${marker}]`)];
    // The root is a part too when the host marks it; keep document order.
    if (root.hasAttribute(marker)) {
      found.unshift(root);
    }
    return found;
  };

  const part = (role: string): HTMLElement | undefined => parts(role)[0];

  const set = (role: string, attrs: Record<string, string | undefined>): void => {
    for (const element of parts(role)) {
      for (const [name, next] of Object.entries(attrs)) {
        let memory = written.get(element);
        if (!memory) {
          memory = new Map();
          written.set(element, memory);
        }
        if (!memory.has(name)) {
          memory.set(name, element.hasAttribute(name) ? element.getAttribute(name) : null);
        }
        if (next === undefined) {
          element.removeAttribute(name);
        } else {
          element.setAttribute(name, next);
        }
      }
    }
  };

  const context: AttachContext = {
    props,
    parts,
    part,
    announce(text, announceOptions) {
      announceOnPlatform(text, announceOptions);
    },
    set,
  };

  const result = definition.attach(root, context);
  if (typeof result === "function") {
    cleanup = result;
  }
  // Initial render: attach() wires, update() writes. A definition that only
  // implements attach() therefore still works, but one that implements both
  // gets its attributes either way.
  definition.update?.(root, context);
  // Created after the first render so an api that reads the markup sees the
  // attributes the layer just wrote.
  const api = (definition.api?.(root, context) ?? {}) as Api;

  return {
    root,
    api,
    update(next) {
      if (disposed) {
        return;
      }
      if (next !== undefined) {
        props.set({ ...props.peek(), ...next });
      }
      definition.update?.(root, context);
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      cleanup?.();
      cleanup = undefined;
      // Each attribute goes back to the value it had before the layer's first
      // write, so an attribute the host never set is removed rather than left
      // behind as an empty string.
      for (const [element, memory] of written) {
        for (const [name, previous] of memory) {
          if (previous === null) {
            element.removeAttribute(name);
          } else {
            element.setAttribute(name, previous);
          }
        }
      }
      written.clear();
    },
  };
}

/**
 * Builds an `Attachable` around a reusable behaviour object.
 *
 * The behaviour seam (`createX() → {state, api, bind, dispose}`) and the
 * attachable contract are the same gesture seen from two sides: `create`
 * builds the behaviour once per attach, `bind` wires it to the host markup
 * and returns the gesture cleanup, `api` exposes the behaviour's verbs on
 * the handle, and `dispose` releases what `create` allocated. A behaviour
 * that also projects state onto host attributes implements `update`; one
 * whose writes are all transient needs none — the generic refresh does
 * nothing rather than duplicating the bind's own bookkeeping.
 *
 * Props reach the behaviour two ways: `create` gets the props in effect at
 * attach time, and `context.props` stays live for callbacks that must read
 * the latest values (an `onFullSwipe` prop that changes between gestures).
 */
export function attachable<Behavior, Api>(definition: {
  /** Builds the behaviour from the attach-time props. Runs once per attach. */
  create(props: AttachProps, context: AttachContext): Behavior;
  /** Wires the behaviour to host markup; return its cleanup. */
  bind(root: HTMLElement, behavior: Behavior, context: AttachContext): Cleanup | void;
  /** Re-projects after props or markup changed. Optional. */
  update?(root: HTMLElement, behavior: Behavior, context: AttachContext): void;
  /** The imperative surface, created after the first bind. */
  api?(root: HTMLElement, behavior: Behavior, context: AttachContext): Api;
  /** Releases what `create` allocated. Runs inside the attach cleanup. */
  dispose?(behavior: Behavior): void;
}): Attachable<Api> {
  const behaviors = new WeakMap<HTMLElement, Behavior>();
  return {
    attach(root, context) {
      const behavior = definition.create(context.props.peek(), context);
      behaviors.set(root, behavior);
      const cleanup = definition.bind(root, behavior, context);
      return () => {
        behaviors.delete(root);
        cleanup?.();
        definition.dispose?.(behavior);
      };
    },
    update(root, context) {
      const behavior = behaviors.get(root);
      if (behavior !== undefined) {
        definition.update?.(root, behavior, context);
      }
    },
    api(root, context) {
      const behavior = behaviors.get(root);
      if (behavior === undefined) {
        return {} as Api;
      }
      return (definition.api?.(root, behavior, context) ?? {}) as Api;
    },
  };
}
