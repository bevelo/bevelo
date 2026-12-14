// Keyboard shortcuts for a React host: @bevelo/shortcuts owns the listener,
// scopes and layer awareness, plus React hooks for mounting shortcuts & hints.
//
// @stable — follows semver.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import {
  ariaShortcut,
  createShortcuts,
  formatShortcut,
  matchesShortcut,
  type ShortcutHandler,
  type ShortcutOptions,
  type Shortcuts,
} from "@bevelo/shortcuts";

export { ariaShortcut as ariaKeyshortcuts };
export { createShortcuts, formatShortcut, matchesShortcut };
export type ShortcutKeys = string;
export type {
  FormatShortcutOptions,
  ShortcutHandler,
  ShortcutInfo,
  ShortcutOptions,
  Shortcuts,
  ShortcutsOptions,
  ShortcutPlatform,
} from "@bevelo/shortcuts";

let sharedShortcuts: Shortcuts | null = null;
function getShortcuts(): Shortcuts | null {
  if (typeof document === "undefined") {
    return null;
  }
  if (sharedShortcuts === null) {
    sharedShortcuts = createShortcuts({ target: document });
  }
  return sharedShortcuts;
}

export const shortcuts: Shortcuts = /* @__PURE__ */ new Proxy({} as Shortcuts, {
  get(_target, property) {
    const current = getShortcuts();
    if (current === null) {
      throw new Error("shortcuts: there is no document to listen to");
    }
    const value: unknown = Reflect.get(current, property);
    return typeof value === "function" ? value.bind(current) : value;
  },
});

export interface UseShortcutOptions extends Omit<ShortcutOptions, "element"> {
  readonly when?: () => boolean;
  readonly allowInInput?: boolean | undefined;
  readonly layer?: Element | null | (() => Element | null | undefined) | RefObject<Element | null>;
}

/** Registers a global keyboard shortcut and returns a cleanup callback. */
export function registerShortcut(
  keys: string,
  handler: ShortcutHandler,
  options: ShortcutOptions = {},
): () => void {
  const registry = getShortcuts();
  if (registry === null) {
    return () => {};
  }
  return registry.register(keys, handler, options);
}

/** Binds a keyboard shortcut while the component is mounted. */
export function useShortcut(
  keys: string | null | undefined,
  handler: ShortcutHandler,
  options: UseShortcutOptions = {},
): void {
  const latest = useRef({ handler, options });
  useLayoutEffect(() => {
    latest.current = { handler, options };
  });
  const { scope, description } = options;

  useEffect(() => {
    if (!keys) {
      return;
    }
    const registry = getShortcuts();
    if (registry === null) {
      return;
    }
    // Read at each keystroke: the layer's element may mount after this runs.
    const resolveLayer = (): Element | undefined => {
      const layer = latest.current.options.layer;
      if (layer === null || layer === undefined) return undefined;
      if (typeof layer === "function") return layer() ?? undefined;
      return ("current" in layer ? layer.current : layer) ?? undefined;
    };
    const element = options.layer === undefined ? undefined : resolveLayer;
    return registry.register(
      keys,
      (event) => {
        if (latest.current.options.when && !latest.current.options.when()) {
          return false;
        }
        return latest.current.handler(event);
      },
      {
        ...(scope === undefined ? {} : { scope }),
        ...(description === undefined ? {} : { description }),
        ...(element === undefined ? {} : { element }),
      },
    );
  }, [keys, scope, description]);
}

function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform ?? navigator.userAgent);
}

/**
 * Returns SSR-safe platform-formatted shortcut hint text and aria-keyshortcuts
 * string; both are empty when `keys` is not a chord. The text sits in a
 * left-to-right isolate, so a right-to-left layout keeps "⌘K" in order.
 */
export function useShortcutHint(keys: string | null | undefined): {
  readonly text: string;
  readonly ariaKeyshortcuts: string;
} {
  const [apple, setApple] = useState(false);
  useEffect(() => {
    setApple(isApplePlatform());
  }, []);
  const platform = apple ? "mac" : "other";
  const aria = keys ? ariaShortcut(keys, platform) : undefined;
  return {
    text: aria === undefined ? "" : `⁦${formatShortcut(keys as string, { platform })}⁩`,
    ariaKeyshortcuts: aria ?? "",
  };
}
