// The editor mode of `TriggerMenu` on Solid: with children, the menu opens
// from a text field (an `editor` adapter, or the `<TriggerMenuInput>` inside
// it) when a trigger character is typed, and the host composes the panel from
// the parts below.
//
// core's trigger-field binding reads the field and loads the items; this file
// keeps its state in a signal and hands it to the parts.
//
// @stable — follows semver.

import { Show, createContext, createEffect, createMemo, createSignal, onCleanup, splitProps, untrack, useContext } from "solid-js";
import type { Accessor, JSX } from "solid-js";
import { bindTriggerField, initialTriggerFieldState, insertTriggerItem, textFieldAdapter } from "@bevelo/core";
import type { TextEditorAdapter, TriggerDefinition, TriggerFieldState, TriggerMenuDataItem } from "@bevelo/core";
import { useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** The imperative surface a `TriggerMenu` controller carries, in either mode. */
export interface TriggerMenuApi {
  /** Opens the panel. */
  open(options?: { readonly trigger?: string | undefined }): void;
  /** Closes the panel. */
  close(): void;
  /** Opens a closed panel, or closes an open one. */
  toggle(): void;
  /** Whether the panel is on screen right now. */
  isOpen(): boolean;
  /** Moves focus back to the trigger or the field. */
  focus(): void;
  /** Inserts text into the field at its caret; a no-op on the button. */
  insert(text: string): void;
}

/** What `onSelect`'s second argument carries. */
export interface TriggerMenuSelectDetails {
  readonly trigger?: string | undefined;
  readonly arguments: Record<string, string>;
  readonly insert: (text: string) => void;
}

/** What `<TriggerMenuEmpty>` and `<TriggerMenuStatus>` function children receive. */
export interface TriggerMenuListState {
  readonly empty: boolean;
  readonly loading: boolean;
  readonly query: string;
  readonly count: number;
  readonly status: string;
}

interface EditorScope {
  readonly state: Accessor<TriggerFieldState>;
  readonly open: Accessor<boolean>;
  readonly listState: Accessor<TriggerMenuListState>;
  setInput(element: HTMLInputElement | HTMLTextAreaElement | null): void;
  insert(text: string): void;
  choose(value: string, label: string | undefined): void;
}

const EditorContext = createContext<EditorScope>();

/** Props the editor mode reads from `<TriggerMenu>`. */
export interface EditorTriggerMenuProps {
  readonly open?: boolean | undefined;
  readonly editor?: TextEditorAdapter | undefined;
  readonly triggers?: readonly TriggerDefinition[] | undefined;
  readonly onSelect?: ((value: string, details: TriggerMenuSelectDetails) => unknown) | undefined;
  readonly onQueryChange?: ((query: string, details: { readonly trigger?: string | undefined }) => void) | undefined;
  readonly controller?: Controller<TriggerMenuApi> | undefined;
  readonly children?: JSX.Element;
  readonly class?: string | undefined;
  readonly className?: string | undefined;
  readonly style?: JSX.CSSProperties | string | undefined;
}

const EDITOR_OWNED = ["open", "editor", "triggers", "onSelect", "onQueryChange", "controller", "children", "className"] as const;

/** The editor mode: the field binding, the context, and the wrapper the parts sit in. */
export function TriggerMenuEditor(props: EditorTriggerMenuProps): JSX.Element {
  const [local, element] = splitProps(props, EDITOR_OWNED);
  const [state, setState] = createSignal(initialTriggerFieldState(untrack(() => local.triggers)));
  const [input, setInput] = createSignal<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const editor = createMemo<TextEditorAdapter | undefined>(() => {
    const field = input();
    return local.editor ?? (field === null ? undefined : textFieldAdapter(field));
  });
  const open = (): boolean => local.open ?? state().open;

  createEffect(() => {
    const target = editor();
    const triggers = local.triggers;
    if (target === undefined || triggers === undefined || triggers.length === 0) return;
    onCleanup(
      bindTriggerField(target, {
        triggers,
        onState: (next) => setState(next),
        onQueryChange: (query, details) => local.onQueryChange?.(query, details),
      }),
    );
  });

  const insert = (text: string): void => {
    const target = editor();
    if (target === undefined) return;
    target.insertText(text);
    target.focus();
  };
  const setOpen = (next: boolean): void => {
    setState((previous) => ({ ...previous, open: next }));
  };

  const scope: EditorScope = {
    state,
    open,
    listState: createMemo(() => ({
      empty: state().items.length === 0,
      loading: state().status === "loading",
      query: state().query,
      count: state().items.length,
      status: state().status,
    })),
    setInput,
    insert,
    choose(value, label) {
      const target = editor();
      const current = state();
      if (target !== undefined) insertTriggerItem(target, current, { value, label });
      setOpen(false);
      local.onSelect?.(value, { trigger: current.trigger?.char, arguments: {}, insert });
    },
  };

  useControllerAttach(local.controller, {
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!open()),
    isOpen: open,
    focus: () => editor()?.focus(),
    insert,
  });

  return (
    <EditorContext.Provider value={scope}>
      <div data-slot="trigger-menu" {...element} class={element.class ?? local.className}>
        {local.children}
      </div>
    </EditorContext.Provider>
  );
}

type DivProps = JSX.HTMLAttributes<HTMLDivElement>;
type StateChildren<State> = JSX.Element | ((state: State) => JSX.Element);

/** The panel's content, in the page only while the menu is open unless `keepMounted`. */
export function TriggerMenuContent(props: DivProps & { readonly keepMounted?: boolean | undefined }): JSX.Element {
  const scope = useContext(EditorContext);
  const [own, rest] = splitProps(props, ["keepMounted"]);
  return (
    <Show when={scope === undefined || scope.open() || own.keepMounted === true}>
      <div data-slot="content" {...rest} />
    </Show>
  );
}

/** The listbox. A function child receives `{ items }`: the active trigger's items, read live. */
export function TriggerMenuList(
  props: Omit<DivProps, "children"> & {
    readonly children?: StateChildren<{ readonly items: readonly TriggerMenuDataItem[] }>;
  },
): JSX.Element {
  const scope = useContext(EditorContext);
  const [own, rest] = splitProps(props, ["children"]);
  const state = {
    get items(): readonly TriggerMenuDataItem[] {
      return scope?.state().items ?? [];
    },
  };
  const children = own.children;
  return (
    <div role="listbox" data-part="list" {...rest}>
      {typeof children === "function" ? untrack(() => children(state)) : children}
    </div>
  );
}

/** The text field the menu reads, when the host passes no `editor`. */
export function TriggerMenuInput(props: JSX.InputHTMLAttributes<HTMLInputElement>): JSX.Element {
  const scope = useContext(EditorContext);
  onCleanup(() => scope?.setInput(null));
  return <input data-part="input" {...props} ref={(node) => scope?.setInput(node)} />;
}

/**
 * One item. Choosing it writes `label` (else `value`) over the trigger and its
 * query, closes the menu and reports `onSelect` on the menu; its own
 * `onSelect` runs first with an `insert` for extra text.
 */
export function TriggerMenuItem(
  props: Omit<DivProps, "onSelect"> & {
    readonly value?: string | undefined;
    readonly label?: string | undefined;
    readonly disabled?: boolean | undefined;
    readonly onSelect?: ((value: string, details: { readonly insert: (text: string) => void }) => void) | undefined;
  },
): JSX.Element {
  const scope = useContext(EditorContext);
  const [own, rest] = splitProps(props, ["value", "label", "disabled", "onSelect", "onClick"]);
  return (
    <div
      role="option"
      data-part="option"
      aria-disabled={own.disabled === true ? "true" : undefined}
      data-disabled={own.disabled === true ? "" : undefined}
      {...rest}
      onClick={(event) => {
        if (own.disabled !== true) {
          own.onSelect?.(own.value ?? "", { insert: scope?.insert ?? (() => {}) });
          scope?.choose(own.value ?? "", own.label);
        }
        const host = own.onClick;
        if (typeof host === "function") host(event);
      }}
    />
  );
}

/**
 * Shown while the active trigger has no items. A function child receives the
 * list's state and renders whenever it returns content; plain children render
 * only while the list is empty.
 */
export function TriggerMenuEmpty(
  props: Omit<DivProps, "children"> & { readonly children?: StateChildren<TriggerMenuListState> },
): JSX.Element {
  const scope = useContext(EditorContext);
  const [own, rest] = splitProps(props, ["children"]);
  const content = createMemo(() => {
    const children = own.children;
    const state = scope?.listState() ?? { empty: true, loading: false, query: "", count: 0, status: "idle" };
    if (typeof children === "function") return children(state);
    return state.empty ? children : null;
  });
  return (
    <Show when={content() !== null && content() !== undefined && content() !== false}>
      <div data-part="empty" {...rest}>
        {content()}
      </div>
    </Show>
  );
}

/** A status region; a function child receives the list's state. */
export function TriggerMenuStatus(
  props: Omit<DivProps, "children"> & { readonly children?: StateChildren<TriggerMenuListState> },
): JSX.Element {
  const scope = useContext(EditorContext);
  const [own, rest] = splitProps(props, ["children"]);
  return (
    <div role="status" data-part="status" {...rest}>
      {(() => {
        const children = own.children;
        const state = scope?.listState() ?? { empty: true, loading: false, query: "", count: 0, status: "idle" };
        return typeof children === "function" ? children(state) : children;
      })()}
    </div>
  );
}

/** Help text inside the panel. */
export function TriggerMenuHint(props: DivProps): JSX.Element {
  return <div data-part="hint" {...props} />;
}

/** A set of items. */
export function TriggerMenuGroup(props: DivProps): JSX.Element {
  return <div role="group" data-part="group" {...props} />;
}

/** A group's heading. */
export function TriggerMenuGroupLabel(props: DivProps): JSX.Element {
  return <div data-part="label" data-scope="group" {...props} />;
}

/** An item's icon, hidden from assistive technology. `mirror` flips it in right-to-left text. */
export function TriggerMenuItemIcon(props: JSX.HTMLAttributes<HTMLSpanElement> & { readonly mirror?: boolean | undefined }): JSX.Element {
  const [own, rest] = splitProps(props, ["mirror"]);
  return <span data-part="icon" aria-hidden="true" data-mirror={own.mirror === true ? "" : undefined} {...rest} />;
}

/** A divider between items or groups. */
export function TriggerMenuSeparator(props: DivProps): JSX.Element {
  return <div role="separator" data-part="separator" {...props} />;
}
