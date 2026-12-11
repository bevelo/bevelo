// DOM binding for collection focus recovery. The foundation decides which key
// deserves focus after the remembered one disappears; this binding owns the
// document facts: which element had focus, the order the collection was in, the
// mutation that removed it, and the single focus() call. The walk stays in the
// remembered order, so rows inserted after focus left do not steal recovery.
//
// Internal module: not a public subpath.

import { focusMemory, restoreTarget } from "../foundation/focus/restoration";
import type { FocusMemory } from "../foundation/focus/restoration";

/** Options for {@link bindFocusRestoration}. */
export interface FocusRestorationOptions {
  /** Selector for one focusable collection item. */
  readonly itemSelector: string;
  /** Stable key for an item. Defaults to `data-key`, `data-value`, then `id`. */
  readonly keyFor?: (element: HTMLElement, index: number) => string | undefined;
  /** Whether removal mutations restore focus automatically. Defaults to true. */
  readonly auto?: boolean;
}

/** The focus-recovery binding. */
export interface FocusRestorationBinding {
  /** The last focused key and the collection order seen then. */
  memory(): FocusMemory | undefined;
  /** Re-captures memory from the document right now. */
  capture(): void;
  /** Applies the recovery decision once. Returns true when focus moved. */
  restore(): boolean;
  /** Tears down listeners and the mutation observer. */
  dispose(): void;
}

function defaultKeyFor(element: HTMLElement): string | undefined {
  return element.dataset["key"] ?? element.dataset["value"] ?? (element.id === "" ? undefined : element.id);
}

function meaningfulOutside(element: Element | null, container: HTMLElement): boolean {
  if (element === null || element === container.ownerDocument.body || element === container.ownerDocument.documentElement) {
    return false;
  }
  return !container.contains(element);
}

/**
 * Binds focus recovery to one host-owned collection container.
 *
 * The binding captures memory when focus enters an item. A mutation then asks
 * the pure decision what survived; focus is not pulled back when the user has
 * already moved somewhere meaningful outside the collection.
 */
export function bindFocusRestoration(
  container: HTMLElement,
  options: FocusRestorationOptions,
): FocusRestorationBinding {
  const keyFor = options.keyFor ?? defaultKeyFor;
  let memory: FocusMemory | undefined;
  let disposed = false;
  // Rows first seen in the mutation being recovered may receive a framework's
  // initial focus before the observer runs. That focus is not user memory.
  const knownItems = new WeakSet<HTMLElement>();

  const entries = (): Array<{ readonly element: HTMLElement; readonly key: string }> =>
    [...container.querySelectorAll<HTMLElement>(options.itemSelector)]
      .map((element, index) => ({ element, key: keyFor(element, index) }))
      .filter((entry): entry is { readonly element: HTMLElement; readonly key: string } => entry.key !== undefined);

  const items = (): HTMLElement[] => entries().map((entry) => entry.element);

  const keys = (): string[] => entries().map((entry) => entry.key);

  const focusableItem = (element: HTMLElement): boolean =>
    !element.hidden &&
    element.getAttribute("aria-disabled") !== "true" &&
    (element as HTMLButtonElement).disabled !== true &&
    element.closest("[inert]") === null;

  const keyOfElement = (element: Element | null): string | null => {
    if (!(element instanceof HTMLElement)) return null;
    const item = element.closest<HTMLElement>(options.itemSelector);
    return item === null || !container.contains(item) ? null : keyFor(item, 0) ?? null;
  };

  const elementForKey = (key: string): HTMLElement | undefined =>
    items().find((element, index) => keyFor(element, index) === key);

  function capture(): void {
    const key = keyOfElement(container.ownerDocument.activeElement);
    if (key !== null) {
      memory = focusMemory(key, keys());
    }
  }

  function recover(immediate: boolean): boolean {
    if (memory === undefined) return false;
    const activeElement = container.ownerDocument.activeElement;
    const active = keyOfElement(activeElement);
    if (
      active === null &&
      activeElement instanceof HTMLElement &&
      activeElement !== container &&
      container.contains(activeElement)
    ) {
      return false;
    }
    const decision = restoreTarget(memory, {
      available: entries().filter((entry) => focusableItem(entry.element)).map((entry) => entry.key),
      // An automatic recovery runs in the same mutation batch as any remount
      // focus. Collection focus owned by this binding is not treated as an
      // intentional move; focus outside the collection still is.
      active: immediate ? null : active,
      elsewhere: meaningfulOutside(activeElement, container),
      container: container.hasAttribute("tabindex"),
    });
    if (decision.kind === "focus") {
      elementForKey(decision.key)?.focus();
      return container.ownerDocument.activeElement === elementForKey(decision.key);
    }
    if (decision.kind === "container") {
      container.focus();
      return container.ownerDocument.activeElement === container;
    }
    return false;
  }

  for (const item of items()) {
    knownItems.add(item);
  }

  const onFocusIn = (event: FocusEvent): void => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>(options.itemSelector) : null;
    if (target !== null && knownItems.has(target) && keyOfElement(target) !== null) {
      capture();
    }
  };
  function restore(): boolean {
    return recover(false);
  }

  const observer = new MutationObserver(() => {
    if (!disposed && options.auto !== false) {
      for (const item of items()) {
        knownItems.add(item);
      }
      recover(true);
    }
  });

  container.addEventListener("focusin", onFocusIn);
  observer.observe(container, { childList: true, subtree: true });

  return {
    memory: () => memory,
    capture,
    restore,
    dispose() {
      if (disposed) return;
      disposed = true;
      container.removeEventListener("focusin", onFocusIn);
      observer.disconnect();
    },
  };
}
