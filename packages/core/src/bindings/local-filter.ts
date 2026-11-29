// Local list filtering as a composable behavior. The foundation owns folding,
// matching and ranking; this behavior owns only the query state and input wiring.
// Row rendering, visibility and focus remain the host's or another behavior's.
//
// @experimental — the shape may change in any minor release.

import { filterItems, rankItems } from "../foundation/lists/filter";
import type { TextOf } from "../foundation/lists/filter";

/** Options for {@link createLocalFilter}. */
export interface LocalFilterOptions<Item> {
  /** Items to search, or a getter re-read by refresh(). */
  readonly items: readonly Item[] | (() => readonly Item[]);
  /** Searchable text for one item. */
  readonly textOf: TextOf<Item>;
  /** `filter` preserves order; `rank` puts better matches first. Defaults to filter. */
  readonly mode?: "filter" | "rank";
  readonly initialQuery?: string;
  readonly onChange?: (query: string, items: readonly Item[]) => void;
}

/** Local filter behavior. */
export interface LocalFilterBinding<Item> {
  query(): string;
  items(): readonly Item[];
  setQuery(query: string): void;
  bindInput(element: HTMLInputElement | HTMLTextAreaElement): () => void;
  refresh(): void;
  dispose(): void;
}

/** Creates a local filter. Creation is inert; binding an input is the client act. */
export function createLocalFilter<Item>(options: LocalFilterOptions<Item>): LocalFilterBinding<Item> {
  const source = () => typeof options.items === "function" ? options.items() : options.items;
  let query = options.initialQuery ?? "";
  let visible: readonly Item[] = [];
  let disposed = false;
  const releases = new Set<() => void>();
  const inputs = new Set<HTMLInputElement | HTMLTextAreaElement>();

  function compute(): readonly Item[] {
    return options.mode === "rank"
      ? rankItems(source(), query, options.textOf)
      : filterItems(source(), query, options.textOf);
  }
  function publish(): void {
    visible = compute();
    for (const input of inputs) if (input.value !== query) input.value = query;
    options.onChange?.(query, visible);
  }

  // Creation computes the answer but does not notify: a subscriber asked for
  // changes, and nothing has changed yet. Input binding is the client-side act.
  visible = compute();
  return {
    query: () => query,
    items: () => visible,
    setQuery(next) {
      if (!disposed && next !== query) {
        query = next;
        publish();
      }
    },
    bindInput(element) {
      if (disposed) return () => {};
      inputs.add(element);
      element.value = query;
      const onInput = () => {
        query = element.value;
        publish();
      };
      element.addEventListener("input", onInput);
      const release = () => {
        inputs.delete(element);
        element.removeEventListener("input", onInput);
        releases.delete(release);
      };
      releases.add(release);
      return release;
    },
    refresh() {
      if (!disposed) publish();
    },
    dispose() {
      disposed = true;
      for (const release of [...releases]) release();
    },
  };
}
