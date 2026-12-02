// The inline command list's shared state on Svelte: `<Command>` with children
// and no palette props renders a filtered list the host composes from
// `<CommandItem>` rows, with no dialog and no primitive instance.
//
// The rows register with the list as they are created, so the list knows
// every row's value, label and keywords; core's command-logic decides the
// filter, the highlight and the keys. The parts read this scope from context.
//
// Internal: not exported from any public subpath.

import { getContext, setContext } from "svelte";
import {
  commandEntryMatches,
  commandHighlighted,
  commandKeyAction,
  commandRunnable,
  resolveCommandFilter,
} from "@bevelo/core";
import type { CommandData, CommandEntry, CommandFilterMode, PrimitiveCommandApi } from "@bevelo/core";

/**
 * The imperative surface `Command`'s `api()` returns, in either mode. The
 * palette's primitive methods are no-ops or empty in the inline list, and the
 * page and focus methods are no-ops in the palette.
 */
export type CommandApi = Omit<PrimitiveCommandApi, "run"> & {
  /** Runs a row by value, the highlighted row when none is given. False when there is nothing to run. */
  run(id?: string): boolean;
  /** Pushes a page onto the stack. */
  push(page: string): void;
  /** Pops the top page. */
  pop(): void;
  /** Highlights a row by value; `null` clears the request. */
  setValue(value: string | null): void;
  /** Focuses the search field. */
  focus(): void;
};

/** What `<CommandEmpty>` and `<CommandStatus>` snippets receive. */
export interface CommandListState {
  readonly empty: boolean;
  readonly loading: boolean;
  readonly count: number;
  readonly query: string;
  readonly status: string;
}

/** What a `<CommandItem>` snippet receives. */
export interface CommandItemState {
  readonly highlighted: boolean;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly error: unknown;
}

/** One registered row. */
export interface InlineEntry extends CommandEntry {
  readonly groups: readonly symbol[];
  readonly run: () => void;
}

/** The props the scope reads, through a getter so they stay live. */
export interface InlineCommandOptions {
  readonly query?: string | undefined;
  readonly items?: CommandData | undefined;
  readonly status?: string | undefined;
  readonly pages?: readonly string[] | undefined;
  readonly page?: string | undefined;
  readonly filter?: CommandFilterMode | undefined;
  readonly onRun?: ((id: string) => void) | undefined;
  readonly onInput?: ((query: string) => void) | undefined;
  readonly onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  readonly onPagesChange?: ((pages: string[]) => void) | undefined;
  readonly onPageChange?: ((page: string | undefined) => void) | undefined;
}

const NO_ITEMS: CommandData = [];

/** The palette methods an inline list has no use for: it is always open and owns no ids. */
const inlinePaletteStubs = {
  isOpen: () => true,
  open: () => {},
  close: () => {},
  toggle: () => {},
  matches: () => [],
  options: () => [],
  active: () => undefined,
  runItem: () => {},
  move: () => {},
  inputId: () => "",
  listboxId: () => "",
  optionId: () => "",
  groupLabelId: () => "",
  instanceId: () => "",
} as const;

/** The list's state and the operations its parts call. */
export class InlineCommandScope {
  #options: () => InlineCommandOptions;
  #ownQuery = $state("");
  #requested = $state<string | undefined>(undefined);
  #ownPages = $state.raw<readonly string[]>([]);
  #registry = $state.raw<ReadonlyMap<symbol, () => InlineEntry>>(new Map());
  root: HTMLElement | undefined = undefined;

  constructor(options: () => InlineCommandOptions) {
    this.#options = options;
    const page = options().page;
    if (page !== undefined) this.#ownPages = [page];
  }

  readonly query = $derived.by(() => this.#options().query ?? this.#ownQuery);
  readonly pages = $derived.by(() => {
    const { pages, page } = this.#options();
    return pages ?? (page === undefined ? this.#ownPages : [page]);
  });
  readonly page = $derived.by(() => this.pages[this.pages.length - 1]);
  readonly filter = $derived.by(() => resolveCommandFilter(this.#options().filter));
  readonly items = $derived.by(() => this.#options().items ?? NO_ITEMS);
  readonly entries = $derived.by(() => [...this.#registry.values()].map((read) => read()));
  readonly runnable = $derived.by(() => commandRunnable(this.entries, this.query, this.filter));
  readonly highlighted = $derived.by(() => commandHighlighted(this.runnable, this.#requested));
  readonly state: CommandListState = $derived.by(() => {
    const status = this.#options().status ?? "idle";
    return {
      empty: !this.entries.some((entry) => commandEntryMatches(entry, this.query, this.filter)),
      loading: status === "loading",
      count: this.runnable.length,
      query: this.query,
      status,
    };
  });

  setQuery = (next: string): void => {
    if (this.#options().query === undefined) this.#ownQuery = next;
    this.#options().onInput?.(next);
  };

  highlight = (value: string | undefined): void => {
    this.#requested = value;
    const index = value === undefined ? -1 : this.runnable.findIndex((entry) => entry.value === value);
    this.#options().onHighlight?.(value, { index });
  };

  #setPages(next: readonly string[]): void {
    if (this.#options().pages === undefined) this.#ownPages = next;
    this.#options().onPagesChange?.([...next]);
    this.#options().onPageChange?.(next[next.length - 1]);
  }

  push = (next: string): void => this.#setPages([...this.pages, next]);
  pop = (): void => this.#setPages(this.pages.slice(0, -1));

  run = (value?: string): boolean => {
    const target = value ?? this.highlighted;
    if (target === undefined) return false;
    const entry = this.entries.find((candidate) => candidate.value === target);
    if (entry === undefined) this.report(target);
    else entry.run();
    return true;
  };

  report = (value: string): void => {
    this.#options().onRun?.(value);
  };

  register = (key: symbol, entry: () => InlineEntry): void => {
    this.#registry = new Map(this.#registry).set(key, entry);
  };

  unregister = (key: symbol): void => {
    const next = new Map(this.#registry);
    next.delete(key);
    this.#registry = next;
  };

  matches = (entry: CommandEntry): boolean =>
    this.query === "" || commandEntryMatches(entry, this.query, this.filter);

  groupMatches = (group: symbol): boolean =>
    this.entries.some((entry) => entry.groups.includes(group) && commandEntryMatches(entry, this.query, this.filter));

  keydown = (event: KeyboardEvent): void => {
    const action = commandKeyAction(this.runnable, this.highlighted, event.key);
    if (action === undefined) return;
    event.preventDefault();
    if (action.kind === "highlight") this.highlight(action.entry.value);
    else action.entry.run();
  };

  readonly api: CommandApi = {
    ...inlinePaletteStubs,
    query: () => this.query,
    setQuery: (query) => this.setQuery(query),
    typeQuery: (query) => this.setQuery(query),
    activeId: () => this.highlighted,
    run: (id) => this.run(id),
    runActive: () => {
      this.run();
    },
    count: () => this.runnable.length,
    push: (page) => this.push(page),
    pop: () => this.pop(),
    setValue: (value) => this.highlight(value ?? undefined),
    focus: () => this.root?.querySelector<HTMLInputElement>("input")?.focus(),
  };
}

const SCOPE = Symbol("command-inline");
const GROUPS = Symbol("command-groups");
const ITEM = Symbol("command-item");

export function provideInlineCommand(scope: InlineCommandScope): void {
  setContext(SCOPE, scope);
}

export function inlineCommand(): InlineCommandScope | undefined {
  return getContext<InlineCommandScope | undefined>(SCOPE);
}

export function provideGroup(id: symbol): readonly symbol[] {
  const chain = [...commandGroups(), id];
  setContext(GROUPS, chain);
  return chain;
}

export function commandGroups(): readonly symbol[] {
  return getContext<readonly symbol[] | undefined>(GROUPS) ?? [];
}

/** What a row hands its `<CommandItemText>` and `<CommandShortcut>`. */
export interface CommandItemScope {
  readonly label: () => string;
  readonly shortcut: () => string;
}

export function provideItem(scope: CommandItemScope): void {
  setContext(ITEM, scope);
}

export function commandItem(): CommandItemScope | undefined {
  return getContext<CommandItemScope | undefined>(ITEM);
}

/** A row's text as a reader hears it: aria-hidden icons and shortcuts are skipped. */
export function visibleText(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node instanceof Element && node.getAttribute("aria-hidden") === "true") return "";
  let text = "";
  for (const child of node.childNodes) text += visibleText(child);
  return text;
}
