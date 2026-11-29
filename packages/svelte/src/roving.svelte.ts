// Svelte glue for roving focus: the registry lives in core; the component
// reports each commit from a post-render `$effect`, after the action-attached
// nodes are in place, so focus follows state. Refs are actions here —
// `use:roving.use={value}` on the item — because Svelte has no function refs.
//
// @internal — the adapters are the public surface.

// @experimental — the strict adapter surface follows the primitives; it becomes @stable when they do.

import { createRovingFocusRegistry } from "@ui-kit/core/bindings/roving-focus";

export interface Roving {
  /** Called after each commit; focuses `activeValue` when `request` changed. */
  sync(request: number, activeValue: string): void;
  /** The action binding one value's node into the registry. */
  use(node: HTMLElement, value: string): { update(next: string): void; destroy(): void };
}

export function createRoving(): Roving {
  const registry = createRovingFocusRegistry(0);
  return {
    sync(request, activeValue) {
      registry.sync(request, activeValue);
    },
    use(node, value) {
      let current = value;
      registry.refFor(current)(node);
      return {
        update(next) {
          registry.refFor(current)(null);
          current = next;
          registry.refFor(current)(node);
        },
        destroy() {
          registry.refFor(current)(null);
        },
      };
    },
  };
}
