// Typing-to-navigate as a DOM binding: the buffer and the matching rules are
// the foundation's pure `typeaheadStep`; this module owns only what pure logic
// cannot — the keydown listener, the buffer between keystrokes, and the one
// `focus()` call when a row matches.
//
// Composition with a roving group needs no shared state: focus is the
// integration point. The binding focuses the matched item, the roving engine
// sees the focus event and moves its tab stop, and neither knows the other
// exists — which is what makes either of them usable without the other.
//
// Internal module: not a public subpath.

import { typeaheadStep } from "../foundation/lists/typeahead";
import type { TypeaheadRow } from "../foundation/lists/typeahead";

export interface TypeaheadBindingOptions {
  /** Selector for the items. Defaults to the container's element children. */
  readonly itemSelector?: string;
  /** Row id for one item: defaults to `data-value`, then the item's text. */
  readonly idFor?: (item: HTMLElement, index: number) => string;
  /** What landing on a row means. Defaults to focusing the item — the right
   * answer when the binding composes with a roving group. */
  readonly navigate?: (item: HTMLElement, id: string) => void;
  /** Whether the search wraps past the ends. Defaults to true. */
  readonly wrap?: boolean;
}

function defaultIdFor(item: HTMLElement, index: number): string {
  return item.getAttribute("data-value") ?? (item.textContent ?? "").trim() ?? String(index);
}

/**
 * Binds typing-to-navigate to a container's items. Printable single keys
 * without modifiers accumulate into the search buffer; a key that matches
 * nothing is not consumed, so it falls through to whatever contains the list.
 * Returns the release function.
 */
export function bindTypeahead(
  container: HTMLElement,
  options: TypeaheadBindingOptions = {},
): () => void {
  let buffer = "";

  const items = (): HTMLElement[] => {
    const scope = options.itemSelector === undefined ? container.children : container.querySelectorAll(options.itemSelector);
    return [...scope].filter((item): item is HTMLElement => item instanceof HTMLElement);
  };

  const rows = (): { row: TypeaheadRow; element: HTMLElement }[] =>
    items().map((element, index) => ({
      element,
      row: {
        id: (options.idFor ?? defaultIdFor)(element, index),
        label: (element.textContent ?? "").trim(),
        disabled: element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true",
      },
    }));

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing) return;
    if ([...event.key].length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
    const list = rows();
    if (list.length === 0) return;

    const active = container.ownerDocument.activeElement;
    const from = list.find(({ element }) => element === active)?.row.id ?? null;
    const step = typeaheadStep(
      list.map(({ row }) => row),
      from,
      buffer,
      event.key,
      options.wrap === undefined ? {} : { wrap: options.wrap },
    );
    if (!step.claimed) {
      buffer = "";
      return;
    }
    buffer = step.buffer;
    const target = list.find(({ row }) => row.id === step.target);
    if (target === undefined) return;
    event.preventDefault();
    if (options.navigate !== undefined) {
      options.navigate(target.element, target.row.id);
    } else {
      target.element.focus();
    }
  };

  container.addEventListener("keydown", onKeyDown);
  return () => container.removeEventListener("keydown", onKeyDown);
}
