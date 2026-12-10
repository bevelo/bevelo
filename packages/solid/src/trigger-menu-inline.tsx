// The editor mode of `TriggerMenu` on Solid: with children, the menu opens
// from a text field (an `editor` adapter, or the `<TriggerMenuInput>` inside
// it) when a trigger character is typed, and the host composes the panel from
// the parts below.
//
// core's trigger session owns matching, arguments, dismissal, loading order and
// replacement; this file owns Solid reactivity, composition and DOM wiring.
//
// @stable — follows semver.

import {
  Show,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  onCleanup,
  splitProps,
  useContext,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import type { Accessor, JSX } from "solid-js";
import type { ChangeDetails, TextEditorAdapter, TriggerDefinition, TriggerMenuDataItem } from "@bevelo/core";
import {
  closedTriggerSession,
  createTriggerFieldEditor,
  createTriggerPanel,
  createTriggerSession,
} from "@bevelo/core/trigger-session";
import type {
  TriggerFieldElement,
  TriggerLoadStatus,
  TriggerOpenReason,
  TriggerPanel,
  TriggerSelectDetails,
  TriggerSession,
  TriggerSessionEditor,
  TriggerSessionState,
} from "@bevelo/core/trigger-session";
import { useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { renderUntrackedChildren, withState } from "./headless-props";
import type { StateChildren } from "./headless-props";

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
export type TriggerMenuSelectDetails = TriggerSelectDetails;

/** What `<TriggerMenuEmpty>` and `<TriggerMenuStatus>` function children receive. */
export interface TriggerMenuListState {
  readonly empty: boolean;
  readonly loading: boolean;
  readonly query: string;
  readonly count: number;
  readonly status: TriggerLoadStatus;
}

/** What a `<TriggerMenuList>` function child receives. */
export interface TriggerMenuItemsState extends TriggerMenuListState {
  readonly items: readonly TriggerMenuDataItem[];
  readonly open: boolean;
  readonly trigger: string | null;
  readonly argument: string | null;
}

interface EditorScope {
  readonly id: string;
  readonly state: Accessor<TriggerSessionState>;
  readonly open: Accessor<boolean>;
  readonly listState: Accessor<TriggerMenuListState>;
  readonly statusText: Accessor<string>;
  readonly naming: Accessor<Record<string, string>>;
  readonly session: TriggerSession;
  setInput(element: Element | null): void;
  setPanel(element: HTMLElement | null): void;
}

const EditorContext = createContext<EditorScope>();

/** Props the editor mode reads from `<TriggerMenu>`. */
export interface EditorTriggerMenuProps {
  readonly open?: boolean | undefined;
  readonly editor?: TextEditorAdapter | TriggerSessionEditor | undefined;
  readonly triggers?: readonly TriggerDefinition[] | undefined;
  readonly autoHighlight?: boolean | undefined;
  readonly onSelect?: ((value: string, details: TriggerMenuSelectDetails) => unknown) | undefined;
  readonly onQueryChange?:
    | ((query: string, details: { readonly trigger?: string | undefined; readonly argument?: string | undefined }) => void)
    | undefined;
  readonly onOpenChange?: ((open: boolean, details?: ChangeDetails<TriggerOpenReason>) => void) | undefined;
  readonly controller?: Controller<TriggerMenuApi> | undefined;
  readonly children?: JSX.Element;
  readonly class?: string | undefined;
  readonly className?: string | undefined;
  readonly style?: JSX.CSSProperties | string | undefined;
}

const EDITOR_OWNED = [
  "open",
  "editor",
  "triggers",
  "autoHighlight",
  "onSelect",
  "onQueryChange",
  "onOpenChange",
  "controller",
  "children",
  "className",
] as const;

const EMPTY_TRIGGERS: readonly TriggerDefinition[] = [];

/** An item value as an id fragment, so every option's id is a valid attribute. */
const idPart = (value: string): string => value.replace(/[^A-Za-z0-9_-]+/gu, "-");

/** The field's own element, which may sit inside whatever composition produced it. */
function resolveField(node: Element | null): TriggerFieldElement | null {
  if (node === null) return null;
  if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) return node;
  return node.querySelector<TriggerFieldElement>("input, textarea");
}

/** How the list is named: like the field, by its labels or its own `aria-label`. */
function listNaming(field: HTMLElement, id: string): Record<string, string> {
  const labelledBy = field.getAttribute("aria-labelledby");
  if (labelledBy !== null) return { "aria-labelledby": labelledBy };
  const labels = Array.from((field as { labels?: NodeListOf<HTMLLabelElement> | null }).labels ?? []);
  if (labels.length > 0) {
    return {
      "aria-labelledby": labels.map((label, index) => (label.id ||= `${id}-label-${index}`)).join(" "),
    };
  }
  const label = field.getAttribute("aria-label");
  return label === null ? {} : { "aria-label": label };
}

function isSessionEditor(editor: TextEditorAdapter | TriggerSessionEditor): editor is TriggerSessionEditor {
  const candidate = editor as Partial<TriggerSessionEditor>;
  return (
    typeof candidate.textBefore === "function" &&
    typeof candidate.caret === "function" &&
    typeof candidate.rectAt === "function" &&
    typeof candidate.replace === "function" &&
    typeof candidate.subscribe === "function" &&
    typeof candidate.composing === "function"
  );
}

/** The editor mode: the core session, the context, and the wrapper the parts sit in. */
export function TriggerMenuEditor(props: EditorTriggerMenuProps): JSX.Element {
  const [local, element] = splitProps(props, EDITOR_OWNED);
  const [sessionState, setSessionState] = createSignal<TriggerSessionState>(closedTriggerSession);
  const [input, setInput] = createSignal<Element | null>(null);
  const [panel, setPanel] = createSignal<HTMLElement | null>(null);
  const [statusText, setStatusText] = createSignal("");
  const [naming, setNaming] = createSignal<Record<string, string>>({});
  const id = `bevelo-trigger-menu-${createUniqueId().replace(/[^A-Za-z0-9_-]/gu, "")}`;

  let editorReference: TriggerSessionEditor | undefined;
  let fieldReference: HTMLElement | null = null;
  let panelApi: TriggerPanel | undefined;

  const session = createTriggerSession({
    triggers: () => local.triggers ?? EMPTY_TRIGGERS,
    editor: () => editorReference,
    autoHighlight: () => local.autoHighlight ?? true,
    onState: (next) => setSessionState(next),
    onOpenChange: (next, details) => local.onOpenChange?.(next, details),
    onQueryChange: (query, details) => local.onQueryChange?.(query, details),
    onSelect: (value, details) => local.onSelect?.(value, details),
    onStatus: (message) => setStatusText(message),
  });

  const ownField = createMemo<HTMLElement | null>(() => {
    const supplied = local.editor?.element ?? null;
    if (supplied !== null) return supplied;
    return resolveField(input());
  });
  const target = createMemo<HTMLElement | null>(() => ownField());
  const open = createMemo(() => local.open ?? sessionState().open);
  const state = createMemo(() => {
    const current = sessionState();
    const visible = open();
    return current.open === visible ? current : { ...current, open: visible };
  });

  createEffect(() => {
    const node = target();
    if (node === null) {
      editorReference = undefined;
      fieldReference = null;
      return;
    }
    fieldReference = node;
    const supplied = local.editor;
    const richEditor = supplied !== undefined && isSessionEditor(supplied) ? supplied : undefined;
    editorReference = richEditor ?? createTriggerFieldEditor(node as TriggerFieldElement);
    const stop = session.attach();
    const document = node.ownerDocument;
    const onKeyDown = (event: KeyboardEvent): void => {
      const targetNode = event.target;
      if (targetNode instanceof Node && node.contains(targetNode)) session.onKeyDown(event);
    };
    document.addEventListener("keydown", onKeyDown, true);
    onCleanup(() => {
      document.removeEventListener("keydown", onKeyDown, true);
      stop();
      editorReference = undefined;
      fieldReference = null;
    });
  });

  // The field's fixed ARIA. An <input> is a combobox; a <textarea> stays a
  // textbox, which ARIA forbids `aria-expanded` on.
  createEffect(() => {
    const node = target();
    if (node === null) return;
    const combobox = node.localName === "input";
    node.setAttribute("aria-autocomplete", "list");
    node.setAttribute("aria-haspopup", "listbox");
    if (combobox) node.setAttribute("role", "combobox");
    setNaming(listNaming(node, id));
    onCleanup(() => {
      node.removeAttribute("aria-autocomplete");
      node.removeAttribute("aria-haspopup");
      if (combobox) node.removeAttribute("role");
      setNaming({});
    });
  });

  // The field's live ARIA: what it controls, and the option an arrow key chose.
  createEffect(() => {
    const node = target();
    if (node === null) return;
    const visible = open();
    const current = state();
    if (node.localName === "input") node.setAttribute("aria-expanded", String(visible));
    if (visible) node.setAttribute("aria-controls", `${id}-list`);
    else node.removeAttribute("aria-controls");
    const active =
      visible && current.navigated && current.highlighted !== null ? `${id}-option-${idPart(current.highlighted)}` : null;
    if (active === null) node.removeAttribute("aria-activedescendant");
    else node.setAttribute("aria-activedescendant", active);
    onCleanup(() => {
      node.removeAttribute("aria-controls");
      node.removeAttribute("aria-activedescendant");
      if (node.localName === "input") node.removeAttribute("aria-expanded");
    });
  });

  const ensurePanel = (): TriggerPanel => {
    panelApi ??= createTriggerPanel({
      isOpen: () => open(),
      anchorOffset: () => session.anchorOffset(),
      field: () => fieldReference,
      rectAt: (offset) => editorReference?.rectAt(offset) ?? null,
      dismiss: (reason, event) => session.close(reason as TriggerOpenReason, event),
    });
    return panelApi;
  };
  createEffect(() => {
    ensurePanel().sync(open() ? panel() : null);
  });

  useControllerAttach(local.controller, {
    open: (options) => {
      session.openAt(options?.trigger);
    },
    close: () => session.close(),
    toggle: () => {
      if (open()) session.close();
      else session.openAt();
    },
    isOpen: () => open(),
    focus: () => fieldReference?.focus(),
    insert: (text) => session.insert(text),
  });

  onCleanup(() => {
    panelApi?.dispose();
    panelApi = undefined;
    session.dispose();
  });

  const scope: EditorScope = {
    id,
    state,
    open,
    listState: createMemo(() => {
      const current = state();
      const count = current.items.length;
      const loading = current.status === "loading";
      return {
        empty: count === 0 && !loading,
        loading,
        query: current.query,
        count,
        status: current.status,
      };
    }),
    statusText,
    naming,
    session,
    setInput,
    setPanel,
  };

  return (
    <EditorContext.Provider value={scope}>
      <div data-slot="trigger-menu" {...element} class={element.class ?? local.className}>
        {local.children}
      </div>
    </EditorContext.Provider>
  );
}

type DivProps = JSX.HTMLAttributes<HTMLDivElement>;

/** The panel's content, in the page only while the menu is open unless `keepMounted`. */
export function TriggerMenuContent(props: DivProps & { readonly keepMounted?: boolean | undefined }): JSX.Element {
  const scope = useContext(EditorContext);
  const [own, rest] = splitProps(props, ["keepMounted"]);
  onCleanup(() => scope?.setPanel(null));
  return (
    <Show when={scope === undefined || scope.open() || own.keepMounted === true}>
      <div
        data-slot="content"
        id={scope === undefined ? undefined : `${scope.id}-content`}
        onPointerDown={(event) => event.preventDefault()}
        {...rest}
        ref={(node) => scope?.setPanel(node)}
      />
    </Show>
  );
}

/** The listbox. A function child receives the active trigger's items, read live. */
export function TriggerMenuList(
  props: Omit<DivProps, "children"> & {
    readonly children?: StateChildren<TriggerMenuItemsState>;
  },
): JSX.Element {
  const scope = useContext(EditorContext);
  const [own, rest] = splitProps(props, ["children"]);
  const itemsState = {
    get items(): readonly TriggerMenuDataItem[] {
      return scope?.state().items ?? [];
    },
    get open(): boolean {
      return scope?.state().open ?? false;
    },
    get trigger(): string | null {
      return scope?.state().char ?? null;
    },
    get argument(): string | null {
      return scope?.state().argument ?? null;
    },
    get empty(): boolean {
      return scope?.listState().empty ?? true;
    },
    get loading(): boolean {
      return scope?.listState().loading ?? false;
    },
    get query(): string {
      return scope?.state().query ?? "";
    },
    get count(): number {
      return scope?.state().items.length ?? 0;
    },
    get status(): TriggerLoadStatus {
      return scope?.state().status ?? "idle";
    },
  };
  return (
    <div
      role="listbox"
      data-part="list"
      id={scope === undefined ? undefined : `${scope.id}-list`}
      {...scope?.naming()}
      {...rest}
    >
      {renderUntrackedChildren(own.children, itemsState)}
    </div>
  );
}

type TriggerMenuInputProps = (
  | ({ readonly multiline?: false | undefined } & JSX.InputHTMLAttributes<HTMLInputElement>)
  | ({ readonly multiline: true } & JSX.TextareaHTMLAttributes<HTMLTextAreaElement>)
) & { readonly ref?: unknown };

/** The text field the menu reads, when the host passes no `editor`. */
export function TriggerMenuInput(props: TriggerMenuInputProps): JSX.Element {
  const scope = useContext(EditorContext);
  const [own, rest] = splitProps(props, ["multiline", "ref"]);
  onCleanup(() => scope?.setInput(null));
  return (
    <Dynamic
      component={own.multiline === true ? "textarea" : "input"}
      data-part="input"
      data-slot="trigger-menu-input"
      {...rest}
      ref={(node: Element) => {
        scope?.setInput(node);
        const host = own.ref;
        if (typeof host === "function") (host as (value: Element) => void)(node);
      }}
    />
  );
}

/**
 * One item. Choosing it writes it over the trigger and its query, closes the
 * menu and reports `onSelect` on the menu; its own `onSelect` runs first with
 * an `insert` for extra text.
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
  const [own, rest] = splitProps(props, ["value", "label", "disabled", "onSelect", "onClick", "onPointerMove"]);
  const value = () => own.value ?? "";
  return (
    <div
      role="option"
      data-part="option"
      id={scope === undefined ? undefined : `${scope.id}-option-${idPart(value())}`}
      aria-selected={scope?.state().highlighted === value() ? "true" : "false"}
      aria-disabled={own.disabled === true ? "true" : undefined}
      data-disabled={own.disabled === true ? "" : undefined}
      data-highlighted={scope?.state().highlighted === value() ? "" : undefined}
      {...rest}
      onPointerMove={(event) => {
        if (own.disabled !== true) scope?.session.highlight(value());
        const host = own.onPointerMove;
        if (typeof host === "function") host(event);
      }}
      onClick={(event) => {
        if (own.disabled !== true) {
          own.onSelect?.(value(), { insert: (text: string) => scope?.session.insert(text) });
          scope?.session.choose(value(), event);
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
  createEffect(() => scope?.session.notifyEmptyPart());
  const content = createMemo(() => {
    const children = own.children;
    const state = scope?.listState() ?? { empty: true, loading: false, query: "", count: 0, status: "idle" as const };
    if (typeof children === "function") return children(state);
    return state.empty ? children : null;
  });
  return (
    <Show when={content() !== null && content() !== undefined && content() !== false}>
      <div data-part="empty" role="status" aria-live="polite" aria-atomic="true" {...rest}>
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
    <div role="status" aria-live="polite" aria-atomic="true" data-part="status" data-slot="trigger-menu-status" {...rest}>
      {(() => {
        const state = scope?.listState() ?? { empty: true, loading: false, query: "", count: 0, status: "idle" as const };
        return own.children === undefined ? scope?.statusText() : withState(own.children, state);
      })()}
    </div>
  );
}

/** Help text inside the panel. Without children it shows the session's argument hint. */
export function TriggerMenuHint(props: DivProps): JSX.Element {
  const scope = useContext(EditorContext);
  const [own, rest] = splitProps(props, ["children"]);
  const hint = createMemo(() => scope?.state().hint ?? "");
  return (
    <Show when={own.children !== undefined || hint() !== ""}>
      <div data-part="hint" aria-hidden="true" {...rest}>
        {own.children ?? hint()}
      </div>
    </Show>
  );
}

/** A set of items. */
export function TriggerMenuGroup(props: DivProps): JSX.Element {
  return <div role="group" data-part="group" data-slot="trigger-menu-group" {...props} />;
}

/** A group's heading. */
export function TriggerMenuGroupLabel(props: DivProps): JSX.Element {
  return <div data-part="label" data-scope="group" data-slot="trigger-menu-group-label" {...props} />;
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
