// The inline command list on Solid: `<Command>` with children and no palette
// props renders a filtered list the host composes from `<CommandItem>` rows,
// with no dialog and no primitive instance.
//
// The rows register with the list as they are created, so the list knows
// every row's value, label and keywords; core's command-logic decides the
// filter, the highlight and the keys. Pages are a stack: `<CommandPage value>`
// renders only while its value is the top of the stack, and the root page (no
// value) only while the stack is empty.
//
// @stable — follows semver.

import {
  Show,
  createContext,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  splitProps,
  untrack,
  useContext,
} from "solid-js";
import type { Accessor, JSX } from "solid-js";
import {
  commandEntryMatches,
  commandHighlighted,
  commandKeyAction,
  commandRunnable,
  commandTextSegments,
  resolveCommandFilter,
} from "@bevelo/core";
import type {
  CommandData,
  CommandEntry,
  CommandFilter,
  CommandFilterMode,
  CommandTextSegment,
  PrimitiveCommandApi,
} from "@bevelo/core";
import { useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import {
  CommandEmptyPart,
  CommandGroupLabelPart,
  CommandInputPart,
  CommandItemIconPart,
  CommandListPart,
  CommandStatusPart,
} from "./command-parts";

/**
 * The imperative surface a `Command` controller carries, in either mode. The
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

/** What `<CommandEmpty>` and `<CommandStatus>` render functions receive. */
export interface CommandListState {
  readonly empty: boolean;
  readonly loading: boolean;
  readonly count: number;
  readonly query: string;
  readonly status: string;
}

/** What a `<CommandItem>` render function receives. */
export interface CommandItemState {
  readonly highlighted: boolean;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly error: unknown;
}

interface InlineEntry extends CommandEntry {
  readonly groups: readonly symbol[];
  readonly run: () => void;
}

interface InlineScope {
  readonly query: Accessor<string>;
  readonly highlighted: Accessor<string | undefined>;
  readonly filter: Accessor<CommandFilter>;
  readonly state: CommandListState;
  readonly items: Accessor<CommandData>;
  readonly page: Accessor<string | undefined>;
  setQuery(query: string): void;
  highlight(value: string | undefined): void;
  push(page: string): void;
  register(key: symbol, entry: () => InlineEntry): void;
  unregister(key: symbol): void;
  groupMatches(group: symbol): boolean;
  report(value: string): void;
}

const InlineContext = createContext<InlineScope>();
const GroupContext = createContext<readonly symbol[]>([]);
const ItemContext = createContext<{ readonly label: Accessor<string>; readonly shortcut: Accessor<string> }>();

/** Props the inline list reads from `<Command>`. */
export interface InlineCommandProps {
  readonly query?: string | undefined;
  readonly label?: string | undefined;
  readonly items?: CommandData | undefined;
  readonly status?: string | undefined;
  readonly pages?: readonly string[] | undefined;
  readonly onPagesChange?: ((pages: string[]) => void) | undefined;
  readonly page?: string | undefined;
  readonly onPageChange?: ((page: string | undefined) => void) | undefined;
  readonly onRun?: ((id: string) => void) | undefined;
  readonly onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  readonly onInput?: ((query: string) => void) | undefined;
  readonly filter?: CommandFilterMode | undefined;
  readonly controller?: Controller<CommandApi> | undefined;
  readonly children?: JSX.Element;
  readonly class?: string | undefined;
  readonly className?: string | undefined;
  readonly style?: JSX.CSSProperties | string | undefined;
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

const INLINE_OWNED = [
  "query",
  "label",
  "items",
  "status",
  "pages",
  "onPagesChange",
  "page",
  "onPageChange",
  "onRun",
  "onHighlight",
  "onInput",
  "filter",
  "controller",
  "children",
  "className",
] as const;

/** The inline list: state, the context, and the region that hosts the rows. */
export function CommandInline(props: InlineCommandProps): JSX.Element {
  const [local, element] = splitProps(props, INLINE_OWNED);
  const [ownQuery, setOwnQuery] = createSignal("");
  const query = (): string => local.query ?? ownQuery();
  const [requested, setRequested] = createSignal<string | undefined>(undefined);
  const initialPage = untrack(() => local.page);
  const [ownPages, setOwnPages] = createSignal<readonly string[]>(initialPage === undefined ? [] : [initialPage]);
  const pages = (): readonly string[] => local.pages ?? (local.page === undefined ? ownPages() : [local.page]);
  const page = (): string | undefined => pages()[pages().length - 1];
  const filter = createMemo(() => resolveCommandFilter(local.filter));
  const [registry, setRegistry] = createSignal<ReadonlyMap<symbol, () => InlineEntry>>(new Map());
  const entries = createMemo(() => [...registry().values()].map((read) => read()));
  const runnable = createMemo(() => commandRunnable(entries(), query(), filter()));
  const highlighted = createMemo(() => commandHighlighted(runnable(), requested()));
  const status = (): string => local.status ?? "idle";
  let root: HTMLDivElement | undefined;

  const state = createMemo<CommandListState>(() => ({
    empty: !entries().some((entry) => commandEntryMatches(entry, query(), filter())),
    loading: status() === "loading",
    count: runnable().length,
    query: query(),
    status: status(),
  }));

  const setQuery = (next: string): void => {
    if (local.query === undefined) setOwnQuery(next);
    local.onInput?.(next);
  };
  const highlight = (value: string | undefined): void => {
    setRequested(() => value);
    const index = value === undefined ? -1 : runnable().findIndex((entry) => entry.value === value);
    local.onHighlight?.(value, { index });
  };
  const setPages = (next: readonly string[]): void => {
    if (local.pages === undefined) setOwnPages(next);
    local.onPagesChange?.([...next]);
    local.onPageChange?.(next[next.length - 1]);
  };
  const push = (next: string): void => setPages([...pages(), next]);
  const pop = (): void => setPages(pages().slice(0, -1));
  const run = (value?: string): boolean => {
    const target = value ?? highlighted();
    if (target === undefined) return false;
    const entry = entries().find((candidate) => candidate.value === target);
    if (entry === undefined) local.onRun?.(target);
    else entry.run();
    return true;
  };

  const scope: InlineScope = {
    query,
    highlighted,
    filter,
    state: liveState(state),
    items: () => local.items ?? NO_ITEMS,
    page,
    setQuery,
    highlight,
    push,
    register(key, entry) {
      setRegistry((previous) => new Map(previous).set(key, entry));
    },
    unregister(key) {
      setRegistry((previous) => {
        const next = new Map(previous);
        next.delete(key);
        return next;
      });
    },
    groupMatches(group) {
      return entries().some((entry) => entry.groups.includes(group) && commandEntryMatches(entry, query(), filter()));
    },
    report(value) {
      local.onRun?.(value);
    },
  };

  const api: CommandApi = {
    ...inlinePaletteStubs,
    query,
    setQuery,
    typeQuery: setQuery,
    activeId: () => highlighted(),
    run,
    runActive: () => {
      run();
    },
    count: () => runnable().length,
    push,
    pop,
    setValue: (value) => highlight(value ?? undefined),
    focus: () => root?.querySelector<HTMLInputElement>("input")?.focus(),
  };
  useControllerAttach(local.controller, api);

  const onKeyDown = (event: KeyboardEvent): void => {
    const action = commandKeyAction(runnable(), highlighted(), event.key);
    if (action === undefined) return;
    event.preventDefault();
    if (action.kind === "highlight") highlight(action.entry.value);
    else action.entry.run();
  };

  return (
    <InlineContext.Provider value={scope}>
      <div
        {...element}
        class={element.class ?? local.className}
        ref={root}
        role="region"
        aria-label={local.label ?? "Command"}
        data-slot="command"
        onKeyDown={onKeyDown}
      >
        {local.children}
      </div>
    </InlineContext.Provider>
  );
}

/** A row's text as a reader hears it: aria-hidden icons and shortcuts are skipped. */
function visibleText(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node instanceof Element && node.getAttribute("aria-hidden") === "true") return "";
  let text = "";
  for (const child of node.childNodes) text += visibleText(child);
  return text;
}

type DivProps = JSX.HTMLAttributes<HTMLDivElement>;
type StateChildren<State> = JSX.Element | ((state: State) => JSX.Element);

/**
 * Calls a function child once, untracked, with a state whose fields are
 * getters: what the child reads stays live where it reads it, and a change
 * never re-creates the rows (which would register them again).
 */
function renderChildren<State>(children: StateChildren<State> | undefined, state: State): JSX.Element {
  return typeof children === "function" ? untrack(() => (children as (state: State) => JSX.Element)(state)) : children;
}

/**
 * Calls a function child tracked: it runs again when the state it reads
 * changes, so a child that returns plain text ("Searching…") stays current.
 * For content with no rows in it, where re-creating is cheap.
 */
function withState<State>(children: StateChildren<State> | undefined, state: State): JSX.Element {
  return typeof children === "function" ? (children as (state: State) => JSX.Element)(state) : children;
}

/** An object whose fields read the accessor's current value, for a function child to read live. */
function liveState<State extends object>(read: Accessor<State>): State {
  return new Proxy({} as State, {
    get: (_target, key) => read()[key as keyof State],
    has: (_target, key) => key in read(),
    ownKeys: () => Reflect.ownKeys(read()),
    getOwnPropertyDescriptor: (_target, key) => ({
      enumerable: true,
      configurable: true,
      value: read()[key as keyof State],
    }),
  });
}

/** The search field. Outside an inline list it is the palette's `input` part. */
export function CommandInput(props: JSX.InputHTMLAttributes<HTMLInputElement>): JSX.Element {
  const scope = useContext(InlineContext);
  if (scope === undefined) return CommandInputPart(props as never);
  const [own, rest] = splitProps(props, ["onInput"]);
  return (
    <input
      type="text"
      role="combobox"
      aria-expanded="true"
      data-part="input"
      {...rest}
      value={scope.query()}
      onInput={(event) => {
        scope.setQuery(event.currentTarget.value);
        const host = own.onInput;
        if (typeof host === "function") host(event);
      }}
    />
  );
}

/** The listbox. A function child receives `{ items, highlightedValue }`. */
export function CommandList(
  props: Omit<DivProps, "children"> & {
    readonly children?: StateChildren<{ readonly items: CommandData; readonly highlightedValue?: string | undefined }>;
  },
): JSX.Element {
  const scope = useContext(InlineContext);
  const [own, rest] = splitProps(props, ["children"]);
  if (scope === undefined) {
    return CommandListPart({ ...rest, children: renderChildren(own.children, { items: NO_ITEMS }) } as never);
  }
  return (
    <div role="listbox" data-part="list" {...rest}>
      {renderChildren(own.children, {
        get items() {
          return scope.items();
        },
        get highlightedValue() {
          return scope.highlighted();
        },
      })}
    </div>
  );
}

/**
 * Shown while no row matches. A function child receives the list's state and
 * renders whenever it returns content; plain children render only while the
 * list is empty.
 */
export function CommandEmpty(
  props: Omit<DivProps, "children"> & { readonly children?: StateChildren<CommandListState> },
): JSX.Element {
  const scope = useContext(InlineContext);
  const [own, rest] = splitProps(props, ["children"]);
  if (scope === undefined) return CommandEmptyPart({ ...rest, children: own.children } as never);
  const content = createMemo(() => {
    const children = own.children;
    if (typeof children === "function") return children(scope.state);
    return scope.state.empty ? children : null;
  });
  return (
    <Show when={content() !== null && content() !== undefined && content() !== false}>
      <div data-part="empty" {...rest}>
        {content()}
      </div>
    </Show>
  );
}

/** A polite live region; a function child receives the list's state. */
export function CommandStatus(
  props: Omit<DivProps, "children"> & { readonly children?: StateChildren<CommandListState> },
): JSX.Element {
  const scope = useContext(InlineContext);
  const [own, rest] = splitProps(props, ["children"]);
  if (scope === undefined) return CommandStatusPart({ ...rest, children: own.children } as never);
  return (
    <div role="status" aria-live="polite" data-part="status" {...rest}>
      {withState(own.children, scope.state)}
    </div>
  );
}

/**
 * A titled set of rows, hidden while a query leaves none of them matching. It
 * hides rather than unmounts: its rows stay registered, so the group comes
 * back when a later query matches one of them.
 */
export function CommandGroup(
  props: Omit<DivProps, "children"> & { readonly label?: JSX.Element; readonly heading?: JSX.Element; readonly children?: JSX.Element },
): JSX.Element {
  const scope = useContext(InlineContext);
  const id = Symbol("group");
  const chain = [...useContext(GroupContext), id];
  const [own, rest] = splitProps(props, ["label", "heading", "children"]);
  const visible = (): boolean => scope === undefined || scope.query() === "" || scope.groupMatches(id);
  const title = (): JSX.Element => own.label ?? own.heading;
  return (
    <GroupContext.Provider value={chain}>
      <div role="group" data-part="group" {...rest} hidden={!visible()}>
        <Show when={title()}>
          <div data-part="group-label">{title()}</div>
        </Show>
        {own.children}
      </div>
    </GroupContext.Provider>
  );
}

/** A group's heading. Outside an inline list it is the palette's `group-label` part. */
export function CommandGroupLabel(props: DivProps): JSX.Element {
  const scope = useContext(InlineContext);
  if (scope === undefined) return CommandGroupLabelPart(props as never);
  return <div data-part="group-label" {...props} />;
}

/** A row's icon, hidden from assistive technology. `mirror` flips it in right-to-left text. */
export function CommandItemIcon(props: JSX.HTMLAttributes<HTMLSpanElement> & { readonly mirror?: boolean | undefined }): JSX.Element {
  const scope = useContext(InlineContext);
  const [own, rest] = splitProps(props, ["mirror"]);
  if (scope === undefined) return CommandItemIconPart({ ...rest, ...(own.mirror === true ? { "data-mirror": "" } : {}) } as never);
  return <span data-part="item-icon" aria-hidden="true" data-mirror={own.mirror === true ? "" : undefined} {...rest} />;
}

/** A divider between rows or groups. */
export function CommandSeparator(props: DivProps): JSX.Element {
  return <div role="separator" data-slot="command-separator" {...props} />;
}

export type CommandItemProps = Omit<DivProps, "onSelect" | "children"> & {
  readonly value?: string | undefined;
  readonly label?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly shortcut?: string | undefined;
  readonly page?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onSelect?: ((value: string) => unknown) | undefined;
  readonly children?: StateChildren<CommandItemState>;
};

/**
 * One row. Its value is `value`, else its label; its label is `label`, else the
 * text it first renders. Choosing it pushes `page` when given, calls
 * `onSelect` (a returned promise marks the row pending until it settles) and
 * reports `onRun`.
 */
export function CommandItem(props: CommandItemProps): JSX.Element {
  const scope = useContext(InlineContext);
  const groups = useContext(GroupContext);
  const [own, rest] = splitProps(props, [
    "value",
    "label",
    "keywords",
    "shortcut",
    "page",
    "disabled",
    "onSelect",
    "children",
    "onClick",
  ]);
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal<unknown>(undefined);
  const [text, setText] = createSignal("");
  const label = (): string => own.label ?? (text() === "" ? (own.value ?? "") : text());
  const value = (): string => own.value ?? label();
  const disabled = (): boolean => own.disabled === true;
  const key = Symbol("item");

  const choose = (): void => {
    if (disabled()) return;
    if (own.page !== undefined) scope?.push(own.page);
    if (own.onSelect !== undefined) {
      try {
        const result = own.onSelect(value());
        if (result instanceof Promise) {
          setPending(true);
          setError(undefined);
          result.then(
            () => setPending(false),
            (reason: unknown) => {
              setPending(false);
              setError(() => reason);
            },
          );
        }
      } catch (reason) {
        setError(() => reason);
      }
    }
    scope?.report(value());
  };

  if (scope !== undefined) {
    scope.register(key, () => ({
      value: value(),
      label: label(),
      keywords: own.keywords,
      disabled: disabled(),
      groups,
      run: choose,
    }));
    onCleanup(() => scope.unregister(key));
  }

  const visible = (): boolean =>
    scope === undefined ||
    scope.query() === "" ||
    commandEntryMatches({ value: value(), label: label(), keywords: own.keywords }, scope.query(), scope.filter());
  const active = (): boolean => scope?.highlighted() === value();
  const state = (): CommandItemState => ({
    highlighted: active(),
    selected: active(),
    disabled: disabled(),
    pending: pending(),
    error: error(),
  });

  // Without a `label`, the row's text is read once from what it first renders,
  // the way a reader would hear it. Reading it on every change would feed a
  // row's own state text (a spinner's label, a `<CommandItemText>` that renders
  // the label) back into its label.
  let element: HTMLDivElement | undefined;
  onMount(() => {
    if (own.label === undefined && element !== undefined) setText(visibleText(element));
  });

  return (
    <ItemContext.Provider value={{ label, shortcut: () => own.shortcut ?? "" }}>
      <Show when={visible()}>
        <div
          ref={element}
          role="option"
          tabIndex={-1}
          data-part="option"
          data-value={value()}
          aria-selected={active() ? "true" : "false"}
          data-active={active() ? "" : undefined}
          data-highlighted={active() ? "" : undefined}
          data-pending={pending() ? "" : undefined}
          aria-disabled={disabled() ? "true" : undefined}
          data-disabled={disabled() ? "" : undefined}
          {...rest}
          onPointerMove={() => {
            if (scope !== undefined && !disabled() && !active()) scope.highlight(value());
          }}
          onClick={(event) => {
            choose();
            const host = own.onClick;
            if (typeof host === "function") host(event);
          }}
        >
          {withState(own.children, liveState(state))}
        </div>
      </Show>
    </ItemContext.Provider>
  );
}

/** A row's label. A function child receives `{ segments }`: the label split around what the query matched. */
export function CommandItemText(
  props: Omit<JSX.HTMLAttributes<HTMLSpanElement>, "children"> & {
    readonly children?: StateChildren<{ readonly segments: readonly CommandTextSegment[] }>;
  },
): JSX.Element {
  const scope = useContext(InlineContext);
  const item = useContext(ItemContext);
  const [own, rest] = splitProps(props, ["children"]);
  const label = (): string => item?.label() ?? "";
  return (
    <span data-part="option-label" {...rest}>
      {typeof own.children === "function"
        ? own.children({ segments: commandTextSegments(label(), scope?.query() ?? "") })
        : (own.children ?? label())}
    </span>
  );
}

/** The row's `shortcut`, or the children; a function child receives `{ text }`. */
export function CommandShortcut(
  props: Omit<JSX.HTMLAttributes<HTMLSpanElement>, "children"> & {
    readonly children?: StateChildren<{ readonly text: string }>;
  },
): JSX.Element {
  const item = useContext(ItemContext);
  const [own, rest] = splitProps(props, ["children"]);
  const text = (): string => item?.shortcut() ?? "";
  return (
    <span data-part="option-shortcut" aria-hidden="true" {...rest}>
      {typeof own.children === "function" ? own.children({ text: text() }) : (own.children ?? text())}
    </span>
  );
}

/**
 * Rows for one page of the stack: `value` names the page, and a page without a
 * value is the root, shown while the stack is empty.
 */
export function CommandPage(props: {
  readonly id?: string | undefined;
  readonly value?: string | undefined;
  readonly children?: JSX.Element;
}): JSX.Element {
  const scope = useContext(InlineContext);
  return <Show when={scope === undefined || scope.page() === (props.id ?? props.value)}>{props.children}</Show>;
}
