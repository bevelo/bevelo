// Keyboard shortcuts for a React host: @bevelo/shortcuts owns the listener,
// scopes and layer awareness, plus React hooks for mounting shortcuts & hints.
//
// @stable — follows semver.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import {
  createShortcuts,
  formatShortcut,
  matchesShortcut,
  type ShortcutHandler,
  type ShortcutOptions,
  type Shortcuts,
} from "@bevelo/shortcuts";

export { createShortcuts, formatShortcut, matchesShortcut };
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
    const resolveLayer = (): Element | undefined => {
      const layer = latest.current.options.layer;
      if (layer === null || layer === undefined) return undefined;
      if (typeof layer === "function") return layer() ?? undefined;
      return ("current" in layer ? layer.current : layer) ?? undefined;
    };
    const element = resolveLayer();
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

/** Returns SSR-safe platform-formatted shortcut hint text and aria-keyshortcuts string. */
export function useShortcutHint(keys: string): {
  readonly text: string;
  readonly ariaKeyshortcuts: string;
} {
  const [apple, setApple] = useState(false);
  useEffect(() => {
    setApple(isApplePlatform());
  }, []);
  const platform = apple ? "mac" : "other";
  return {
    text: formatShortcut(keys, { platform }),
    ariaKeyshortcuts: keys
      .split("+")
      .map((part) => (part === "mod" ? (apple ? "Meta" : "Control") : part))
      .join("+"),
  };
}
