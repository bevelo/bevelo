// One key listener, many named scopes.
//
// The kit deliberately has no global keyboard registration in any component: an
// `openShortcut` prop on the command palette would need modifier normalisation,
// a typing guard and collision policy, and every component that wanted one would
// reimplement them slightly differently. This module owns that policy once:
//
//   1. One listener per shortcuts instance, on the document (or a supplied one),
//      in the bubble phase. A focused control therefore sees the key first and a
//      preventDefault there means "this keystroke was mine".
//   2. Dispatch is layered like the rest of the kit: a shortcut registered for an
//      element runs only while the platform's top layer contains that element and
//      no hidden or inert ancestor takes it out of use; a shortcut with no element
//      is the page's, and pauses while a modal layer is open. A modal therefore
//      pauses page shortcuts without any component telling it to.
//   3. Scopes are host policy, not DOM state: "palette" can be switched off while
//      a modal owns the keyboard without the shortcuts knowing why. They start
//      off, so a scoped shortcut cannot fire before the surface that owns it is
//      on screen.
//   4. Collisions resolve in registration order — the first enabled registration
//      wins. A host that re-registers a chord to change its action unregisters the
//      old one; silently letting the newest win would make the outcome depend on
//      render order, which changes under HMR and conditional rendering.
//   5. Escape is not claimed unless registered. The platform's layer stack owns
//      dismissal, and a shortcut layer that also swallowed Escape would close two
//      overlays or none, depending on listener order.
//
// `handle` is exported on the instance rather than being purely internal, so a
// host that already owns a key listener (a terminal, an iframe bridge, a test
// harness) can drive the same dispatch without a second listener.
//
// @experimental — may change in any minor release.

import { layers } from "@bevelo/core/platform";
import {
  ariaShortcut,
  detectPlatform,
  matchesChord,
  parseChord,
} from "./keys";
import type { ParsedChord, ShortcutPlatform } from "./keys";

/**
 * What a handler may answer. Returning `false` declines the shortcut: dispatch
 * continues with the next match (if any) and the browser keeps the keystroke.
 * Anything else claims it and the event is prevented.
 */
export type ShortcutHandler = (event: KeyboardEvent) => boolean | void;

export interface ShortcutOptions {
  /**
   * The scope must be active for the shortcut to run; absent means always.
   * Scopes start inactive, so a host registers a scoped shortcut and activates
   * the scope when the surface it belongs to is on screen.
   */
  scope?: string;
  /**
   * Ties the shortcut to an element: it runs only while the platform's top layer
   * contains that element. A page-level shortcut is therefore paused while a
   * modal is open, and a shortcut inside the modal keeps working. A function is
   * read at dispatch, for an element that mounts and unmounts; while it
   * answers no element the shortcut is inactive.
   */
  element?: Element | (() => Element | null | undefined);
  /** Last veto before the handler: queried at dispatch time, not registration. */
  when?: () => boolean;
  /** Stable name used by `keyshortcutsFor` and by list consumers. */
  id?: string;
  /** Human description for a shortcut list ("Save document"). */
  description?: string;
}

/** One registration as `list()` reports it. */
export interface ShortcutInfo {
  /** The chord as registered ("mod+k"). */
  readonly keys: string;
  readonly id?: string;
  readonly description?: string;
  readonly scope?: string;
  /** Whether the shortcut would run right now: scope active, `when` allows,
   * and its element's layer is topmost. */
  readonly enabled: boolean;
}

export interface ShortcutsOptions {
  /** The document the listener attaches to; defaults to the global document so a
   * test can supply a fresh one, and an SSR host can omit it entirely. */
  target?: Document;
  /** Defaults to the navigator's platform. */
  platform?: ShortcutPlatform;
}

export interface Shortcuts {
  /** Adds a binding and returns its unregister. Idempotent to unregister. */
  register(keys: string, handler: ShortcutHandler, options?: ShortcutOptions): () => void;
  /** Turns every shortcut in a scope on or off. Scopes start inactive; a
   * scoped shortcut never runs until its scope has been activated. */
  setScope(scope: string, active: boolean): void;
  /** Every live registration, in registration order. */
  list(): readonly ShortcutInfo[];
  /**
   * Dispatches one key event; returns whether a shortcut claimed it.
   *
   * Ignored without running anything when the event was already prevented, is
   * composing (IME), or repeats because the key is held: a shortcut fires once
   * per physical press. A host with its own listener can call this instead of
   * relying on the one `createShortcuts` installed.
   */
  handle(event: KeyboardEvent): boolean;
  /** Removes the listener and forgets every registration. */
  dispose(): void;
  /** The `aria-keyshortcuts` value for a registration id, for a control's attribute. */
  keyshortcutsFor(id: string): string | undefined;
}

interface Registration {
  readonly keys: string;
  readonly chord: ParsedChord;
  readonly handler: ShortcutHandler;
  readonly options: ShortcutOptions;
  removed: boolean;
}

/** Walks from the event's real target up through ancestors. */
function targetElement(event: KeyboardEvent): Element | undefined {
  if (typeof event.composedPath === "function") {
    for (const node of event.composedPath()) {
      if (node instanceof Element) {
        return node;
      }
    }
  }
  return event.target instanceof Element ? event.target : undefined;
}

/**
 * Whether the keystroke is going into a text field.
 *
 * A plain letter shortcut must not steal typing; a chord with Control, Alt or
 * Meta still must, because those combinations are not how text is entered. The
 * edited element is found through the composed path so a control inside a shadow
 * root counts, and the walk covers a contenteditable's child nodes.
 */
function isTypingTarget(event: KeyboardEvent): boolean {
  let current: Element | null = targetElement(event) ?? null;
  while (current !== null) {
    const tag = current.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") {
      return true;
    }
    const editable = current.getAttribute("contenteditable");
    if (editable !== null && editable !== "false") {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

/** Whether the chord carries a modifier that still means something while typing. */
function hasCommandModifier(chord: ParsedChord): boolean {
  return chord.mod || chord.ctrl || chord.alt || chord.meta;
}

/**
 * Creates one listener over a registry of shortcuts.
 *
 * The listener is installed at creation, not at the first registration: a host
 * that registers on mount and renders before the first paint would otherwise
 * miss the keystroke that arrives between the two. `dispose` removes it.
 */
export function createShortcuts(options: ShortcutsOptions = {}): Shortcuts {
  const platform = options.platform ?? detectPlatform();
  const target: Document | undefined =
    options.target ?? (typeof document === "undefined" ? undefined : document);
  const registrations: Registration[] = [];
  const activeScopes = new Set<string>();
  let disposed = false;

  /**
   * An element shortcut is live while the top layer contains the element (or is
   * the element). No layers at all means the page is topmost, so a shortcut on a
   * toolbar button works normally and is paused the moment any overlay opens.
   */
  const isElementActive = (given: ShortcutOptions["element"]): boolean => {
    const stacked = layers();
    if (given === undefined) {
      // A page shortcut belongs to the page, which a modal layer takes out of use.
      return !stacked.some((layer) => layer.getAttribute("aria-modal") === "true");
    }
    const element = typeof given === "function" ? given() : given;
    // An element that is gone, hidden or inert is out of use, and so is its shortcut.
    if (element === null || element === undefined || element.closest("[hidden], [inert]") !== null) {
      return false;
    }
    const top = stacked[stacked.length - 1];
    if (top === undefined) {
      return true;
    }
    return top === element || top.contains(element);
  };

  const isEnabled = (registration: Registration): boolean => {
    const settings = registration.options;
    if (settings.scope !== undefined && !activeScopes.has(settings.scope)) {
      return false;
    }
    if (settings.when !== undefined && settings.when() !== true) {
      return false;
    }
    return isElementActive(settings.element);
  };

  const handle = (event: KeyboardEvent): boolean => {
    if (disposed) {
      return false;
    }
    // Someone already handled this keydown (a focused control, the platform's
    // Escape dismissal); a shortcut must not run behind its back.
    if (event.defaultPrevented || event.isComposing || event.repeat) {
      return false;
    }
    const typing = isTypingTarget(event);
    for (const registration of registrations) {
      if (registration.removed || !isEnabled(registration)) {
        continue;
      }
      if (!matchesChord(event, registration.chord, platform)) {
        continue;
      }
      if (typing && !hasCommandModifier(registration.chord)) {
        continue;
      }
      if (registration.handler(event) === false) {
        // Declined: the keystroke belongs to whatever comes next.
        continue;
      }
      event.preventDefault();
      return true;
    }
    return false;
  };

  const onKeyDown = (event: Event): void => {
    if (event instanceof KeyboardEvent) {
      handle(event);
    }
  };
  target?.addEventListener("keydown", onKeyDown);

  const register = (
    keys: string,
    handler: ShortcutHandler,
    registrationOptions: ShortcutOptions = {},
  ): (() => void) => {
    if (disposed) {
      throw new Error("createShortcuts: register() was called after dispose()");
    }
    const chord = parseChord(keys);
    if (chord === undefined) {
      throw new TypeError('createShortcuts: "' + keys + '" is not a shortcut chord');
    }
    const registration: Registration = {
      keys,
      chord,
      handler,
      options: { ...registrationOptions },
      removed: false,
    };
    registrations.push(registration);
    return () => {
      if (registration.removed) {
        return;
      }
      registration.removed = true;
      const index = registrations.indexOf(registration);
      if (index !== -1) {
        registrations.splice(index, 1);
      }
    };
  };

  const setScope = (scope: string, active: boolean): void => {
    if (disposed) {
      return;
    }
    if (active) {
      activeScopes.add(scope);
    } else {
      activeScopes.delete(scope);
    }
  };

  const list = (): readonly ShortcutInfo[] => {
    const infos: ShortcutInfo[] = [];
    for (const registration of registrations) {
      if (registration.removed) {
        continue;
      }
      const settings = registration.options;
      infos.push({
        keys: registration.keys,
        enabled: isEnabled(registration),
        ...(settings.id !== undefined ? { id: settings.id } : {}),
        ...(settings.description !== undefined ? { description: settings.description } : {}),
        ...(settings.scope !== undefined ? { scope: settings.scope } : {}),
      });
    }
    return infos;
  };

  const keyshortcutsFor = (id: string): string | undefined => {
    for (const registration of registrations) {
      if (registration.removed || registration.options.id !== id) {
        continue;
      }
      return ariaShortcut(registration.keys, platform);
    }
    return undefined;
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    target?.removeEventListener("keydown", onKeyDown);
    registrations.length = 0;
    activeScopes.clear();
  };

  return { register, setScope, list, handle, dispose, keyshortcutsFor };
}
