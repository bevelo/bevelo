import type { ListDataItem } from "./compound-helpers";
import { ListItems, type ListParts } from "./list-items";
// A trigger menu in two shapes, one component.
//
// With no children it is a button that opens a menu: `triggerMenuPrimitive`
// owns the trigger's contract — the open value the panel reports, the decision a
// press makes, the id, the disabled rule and the focus-return rule — and the
// real `Menu` component hosts the panel. Two behaviours are worth naming,
// because a naive composition would lose them:
//
// - **Escape returns focus to the trigger.** The panel is a layer, so the
//   platform's Escape listener is what closes it; a capture-phase listener here
//   marks the close as "ours" just before that happens. A close by selection
//   marks it in the panel's `onSelect`; an outside press does not, because the
//   pointer already went somewhere else.
// - **A disabled trigger never opens, but always closes.** The policy lives in
//   the primitive's `toggle()`.
//
// With children it is suggestions inside a text field: typing "@" or "/" opens
// a list under the trigger, focus stays in the field, the arrows move a virtual
// highlight, and choosing writes the item over the trigger and its query.
// `createTriggerSession` owns that whole grammar — the levels, the dismissed
// matches, the loading and the keys — and this file owns the elements it is read
// through and the attributes the field carries.
//
// @stable — follows semver.

import {
  Fragment,
  cloneElement,
  createContext,
  createElement,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, MouseEvent, ReactElement, ReactNode, Ref } from "react";
import type { Placement, Schedule } from "@bevelo/core";
import { generateId } from "@bevelo/core";
import { triggerMenuPrimitive } from "@bevelo/core/primitives/trigger-menu";
import type {
  PrimitiveTriggerMenuOptions,
  PrimitiveTriggerMenuRequest,
} from "@bevelo/core/primitives/trigger-menu";
import type { PrimitiveMenuItem } from "@bevelo/core/primitives/menu";
import type { ChangeDetails, TriggerDefinition, TriggerMenuDataItem } from "@bevelo/core";
import type { PartElementProps, RenderProp } from "./primitive";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { Menu, createMenuController } from "./menu-surface";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import {
  closedTriggerSession,
  createTriggerFieldEditor,
  createTriggerPanel,
  createTriggerSession,
  isTriggerSessionEditor,
} from "@bevelo/core/trigger-session";
import { TriggerEditorContext, TriggerTokenContext } from "./trigger-field-context";
import type { TriggerTokenSink } from "@bevelo/core/trigger-session";
import type {
  TriggerFieldElement,
  TriggerLoadStatus,
  TriggerOpenReason,
  TriggerPanel,
  TriggerSession,
  TriggerSessionEditor,
  TriggerSessionState,
} from "@bevelo/core/trigger-session";
export type { TextOffsetRange, TriggerEditorChange } from "@bevelo/core/trigger-session";
export type { TriggerSessionEditor };

/** The root part's state, as a render function sees it. */
// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export interface TriggerMenuPartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly state: "open" | "closed";
}

export type {
  TriggerDefinition,
  TriggerItemsSource,
  TriggerMenuArgument,
  TriggerMenuDataItem,
} from "@bevelo/core";

/** The imperative surface a `TriggerMenu` controller carries. */
export interface TriggerMenuApi {
  /** Opens the panel. */
  open(options?: { readonly trigger?: string | undefined }): void;
  /** Closes the panel and every open submenu. */
  close(): void;
  /** Opens a closed panel, or closes an open one. */
  toggle(): void;
  /** Whether the panel is on screen right now. */
  isOpen(): boolean;
  /** Moves focus back to the trigger or editor. */
  focus(): void;
  /** Inserts text into the attached editor/input at the active caret. */
  insert(text: string): void;
}

export type TriggerMenuSelectHandler = {
  bivarianceHack(
    value: string,
    details: {
      readonly trigger?: string | undefined;
      readonly arguments: Record<string, string>;
      readonly insert: (text: string) => void;
    },
  ): unknown;
}["bivarianceHack"];

export type TriggerMenuProps = {
  /** Visible text of the button. */
  triggerLabel?: string | undefined;
  /** Commands, separators, groups and submenus, passed to the hosted menu. */
  items?: readonly (PrimitiveMenuItem | TriggerMenuDataItem)[] | undefined;
  /** Preferred side for the panel; flips when there is no room. */
  placement?: Placement | undefined;
  /** Accessible name of the panel; defaults to the trigger label. */
  label?: string | undefined;
  /** Reports an activated item by value/id. */
  onSelect?: TriggerMenuSelectHandler | undefined;
  /** The host's value. A present value makes the trigger controlled. */
  open?: boolean | undefined;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** Reported whenever the open value changes. */
  onOpenChange?: ((open: boolean, details: ChangeDetails<string>) => void) | undefined;
  onQueryChange?:
    | ((query: string, details: { readonly trigger?: string | undefined; readonly argument?: string | undefined }) => void)
    | undefined;
  /** Whether choosing a command closes the panel. */
  closeOnSelect?: boolean | undefined;
  /** How long a hover waits before a submenu opens, in milliseconds. */
  hoverDelay?: number | undefined;
  /** The clock hover intent and typeahead run on. */
  schedule?: Schedule | undefined;
  /** A disabled trigger is announced but never opens the panel. */
  disabled?: boolean | undefined;
  /** The trigger button's id; generated when absent. */
  id?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<
    PartElementProps<TriggerMenuPartState>,
    TriggerMenuPartState
  > | undefined;
  /** Receives the wrapper element. */
  ref?: Ref<HTMLElement> | Ref<HTMLDivElement> | undefined;
  /** Receives the trigger's api while mounted. */
  controller?: Controller<TriggerMenuApi> | undefined;
  /** Native field adapter or rich trigger-session editor for editor mode. */
  editor?: TextEditorAdapter | TriggerSessionEditor | undefined;
  /** Trigger configurations (`{ char, items }`) for editor mode. */
  triggers?: readonly TriggerDefinition[] | undefined;
  /** Whether the first match is highlighted as the query changes. Defaults to true. */
  autoHighlight?: boolean | undefined;
  children?: ReactNode;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

export interface TextEditorAdapter {
  readonly element: HTMLInputElement | HTMLTextAreaElement;
  getText(): string;
  getCaret(): number;
  insertText(text: string, replaceFrom?: number, replaceTo?: number): void;
  focus(): void;
}

/** Wraps a native `<input>` or `<textarea>` for inline trigger detection in `<TriggerMenu>`. */
export function textFieldAdapter(element: HTMLInputElement | HTMLTextAreaElement): TextEditorAdapter {
  return {
    element,
    getText: () => element.value,
    getCaret: () => element.selectionStart ?? element.value.length,
    insertText(text, replaceFrom, replaceTo) {
      const start = replaceFrom ?? element.selectionStart ?? element.value.length;
      const end = replaceTo ?? element.selectionEnd ?? start;
      element.value = element.value.slice(0, start) + text + element.value.slice(end);
      const nextPos = start + text.length;
      element.setSelectionRange(nextPos, nextPos);
      element.dispatchEvent(new Event("input", { bubbles: true }));
    },
    focus: () => element.focus(),
  };
}

type TriggerHandleInternals = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

export function TriggerMenu(props: TriggerMenuProps): ReactElement {
  return props.children === undefined
    ? createElement(TriggerMenuButton, props)
    : createElement(TriggerMenuEditor, props);
}

TriggerMenu.displayName = "trigger-menu";

function TriggerMenuButton(props: TriggerMenuProps): ReactElement {
  const {
    triggerLabel = "Menu",
    items,
    placement,
    label = "",
    onSelect,
    open,
    defaultOpen,
    onOpenChange,
    onQueryChange: _onQueryChange,
    closeOnSelect,
    hoverDelay,
    schedule,
    disabled,
    id,
    className,
    style,
    render,
    ref: hostRef,
    controller,
    editor: _editor,
    triggers: _triggers,
    autoHighlight: _autoHighlight,
    children: _children,
    ...element
  } = props;

  const buttonElement = useRef<HTMLButtonElement | null>(null);
  // The panel this trigger opens. Held by the component, not exposed to the host.
  const [menu] = useState(createMenuController);

  const requestRef = useRef<(request: PrimitiveTriggerMenuRequest) => void>(() => {});
  requestRef.current = (request) => {
    if (request === "open") {
      menu.open();
      return;
    }
    menu.close();
  };
  const requestToggle = useCallback((request: PrimitiveTriggerMenuRequest) => {
    requestRef.current(request);
  }, []);

  const options: Record<string, unknown> = {
    triggerLabel,
    items: (items ?? EMPTY_ITEMS) as readonly PrimitiveMenuItem[],
    requestToggle,
  };
  if (placement !== undefined) options["placement"] = placement;
  if (label !== "") options["label"] = label;
  if (open !== undefined) options["open"] = open;
  if (defaultOpen !== undefined) options["defaultOpen"] = defaultOpen;
  if (closeOnSelect !== undefined) options["closeOnSelect"] = closeOnSelect;
  if (hoverDelay !== undefined) options["hoverDelay"] = hoverDelay;
  if (schedule !== undefined) options["schedule"] = schedule;
  if (disabled !== undefined) options["disabled"] = disabled;
  if (id !== undefined) options["id"] = id;

  const handle = usePrimitive(
    triggerMenuPrimitive,
    options as Partial<PrimitiveTriggerMenuOptions>,
  );
  const api = handle.api;
  const controllerApi = useMemo<TriggerMenuApi>(
    () => ({
      open: () => menu.open(),
      close: () => menu.close(),
      toggle: () => {
        if (menu.isOpen()) {
          menu.close();
        } else {
          menu.open();
        }
      },
      isOpen: () => menu.isOpen(),
      focus: () => buttonElement.current?.focus(),
      insert: () => {},
    }),
    [menu],
  );
  useControllerAttach(controller, controllerApi);

  const openChange = useCallback(
    (next: boolean, details: ChangeDetails<string>) => {
      const shouldFocus = api.observeOpen(next);
      onOpenChange?.(next, details);
      if (!next && shouldFocus) {
        buttonElement.current?.focus();
      }
    },
    [api, onOpenChange],
  );

  const select = useCallback(
    (selected: string) => {
      // A command chosen from the trigger returns focus there when the panel
      // closes.
      api.markReturnFocus();
      if (onSelect) {
        if (onSelect.length > 1) {
          onSelect(selected, { arguments: {}, insert: () => {} });
        } else {
          (onSelect as (v: string) => void)(selected);
        }
      }
    },
    [api, onSelect],
  );

  const panelLabel = label === "" ? triggerLabel : label;
  const panel = createElement(Menu, {
    controller: menu,
    anchor: () => buttonElement.current ?? undefined,
    items: items as readonly PrimitiveMenuItem[] | undefined,
    placement,
    label: panelLabel,
    open,
    defaultOpen,
    closeOnSelect,
    hoverDelay,
    schedule,
    onSelect: select,
    onOpenChange: openChange,
  });

  const triggerPart = usePart(handle, "trigger", {
    ref: (node: HTMLElement | null) => {
      buttonElement.current = node instanceof HTMLButtonElement ? node : null;
    },
    children: triggerLabel,
  });
  const hostPart = usePart(handle, "menu-host");

  return usePart(
    handle as unknown as TriggerHandleInternals,
    "root",
    {
      ...element,
      className,
      style,
      ref: hostRef,
      children: createElement(
        Fragment,
        null,
        triggerPart as ReactNode,
        hostPart as ReactNode,
        panel as ReactNode,
      ),
    },
    render,
  ) as ReactElement;
}

/** A controller for a `TriggerMenu`: its open state and focus, while mounted. */
export function createTriggerMenuController(): Controller<TriggerMenuApi> {
  return createController<TriggerMenuApi>();
}

/** An item value as an id fragment, so every option's id is a valid attribute. */
const idPart = (value: string): string => value.replace(/[^A-Za-z0-9_-]+/gu, "-");

/** The field's own element, which may sit inside whatever `render` produced. */
function resolveField(node: Element | null): TriggerFieldElement | null {
  if (node === null) return null;
  if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) return node;
  return node.querySelector<TriggerFieldElement>("input, textarea");
}

/**
 * How the list is named: like the field, by its labels or its own `aria-label`.
 * Never by the field itself, whose name as a reference would be its text.
 */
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

interface TriggerMenuCompoundScope {
  readonly id: string;
  readonly state: TriggerSessionState;
  readonly statusText: string;
  readonly naming: Record<string, string>;
  readonly session: TriggerSession;
  readonly setField: (node: Element | null) => void;
  readonly setPanel: (node: HTMLElement | null) => void;
}

const TriggerMenuScope = createContext<TriggerMenuCompoundScope | null>(null);


function TriggerMenuEditor(props: TriggerMenuProps): ReactElement {
  const {
    open,
    className,
    style,
    ref: hostRef,
    controller,
    editor,
    children,
    triggerLabel: _triggerLabel,
    items: _items,
    placement: _placement,
    label: _label,
    onSelect: _onSelect,
    defaultOpen: _defaultOpen,
    onOpenChange: _onOpenChange,
    onQueryChange: _onQueryChange,
    closeOnSelect: _closeOnSelect,
    hoverDelay: _hoverDelay,
    schedule: _schedule,
    disabled: _disabled,
    id: _id,
    render: _render,
    triggers: _triggers,
    autoHighlight: _autoHighlight,
    ...element
  } = props;

  const [id] = useState(() => generateId("trigger-menu"));
  const latest = useRef(props);
  latest.current = props;
  const [field, setFieldNode] = useState<Element | null>(null);
  const [panel, setPanelNode] = useState<HTMLElement | null>(null);
  const [state, setState] = useState<TriggerSessionState>(closedTriggerSession);
  const [statusText, setStatusText] = useState("");
  const [naming, setNaming] = useState<Record<string, string>>({});
  const fieldRef = useRef<HTMLElement | null>(null);
  const editorRef = useRef<TriggerSessionEditor | undefined>(undefined);
  const openRef = useRef(false);
  // A composed host's token sink takes the choices only for its own field.
  const tokenSink = useContext(TriggerTokenContext);
  const tokenSinkRef = useRef<TriggerTokenSink | null>(null);
  tokenSinkRef.current = editor === undefined && field === null ? tokenSink : null;

  const [session] = useState(() =>
    createTriggerSession({
      triggers: () => latest.current.triggers ?? EMPTY_ITEMS,
      editor: () => editorRef.current,
      autoHighlight: () => latest.current.autoHighlight ?? true,
      onState: setState,
      onOpenChange: (next, details) => latest.current.onOpenChange?.(next, details),
      onQueryChange: (query, details) => latest.current.onQueryChange?.(query, details),
      onSelect: (value, details) => {
        const handler = latest.current.onSelect;
        if (handler === undefined) return undefined;
        if (handler.length > 1) return handler(value, details);
        return (handler as (chosen: string) => unknown)(value);
      },
      tokenSink: () => tokenSinkRef.current ?? undefined,
      onStatus: setStatusText,
    }),
  );

  // An own field (the `editor` prop or a field among the children) wins over the host's editor.
  const hostEditor = useContext(TriggerEditorContext);
  const richEditor = editor !== undefined && isTriggerSessionEditor(editor) ? editor : undefined;
  const ownField = editor?.element ?? resolveField(field);
  const target: HTMLElement | null = ownField ?? hostEditor?.element ?? null;
  fieldRef.current = target;
  const openNow = open ?? state.open;
  openRef.current = openNow;

  // The session follows the field's edits, its caret and its keys. The key
  // listener is in the capture phase, so an open list's Enter wins over the
  // field's own, like a form's submit.
  useEffect(() => {
    if (target === null) {
      editorRef.current = undefined;
      return;
    }
    editorRef.current = richEditor ?? (ownField === null && hostEditor !== null ? hostEditor : createTriggerFieldEditor(target as TriggerFieldElement));
    const stop = session.attach();
    const document = target.ownerDocument;
    const onKeyDown = (event: KeyboardEvent): void => {
      const node = event.target;
      if (node instanceof Node && target.contains(node)) session.onKeyDown(event);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      stop();
      editorRef.current = undefined;
    };
  }, [target, session, ownField, hostEditor, richEditor]);

  // The field's fixed ARIA. An <input> is a combobox; a <textarea> stays a
  // textbox, which ARIA forbids `aria-expanded` on.
  useEffect(() => {
    if (target === null) return;
    const combobox = target.localName === "input";
    target.setAttribute("aria-autocomplete", "list");
    target.setAttribute("aria-haspopup", "listbox");
    if (combobox) target.setAttribute("role", "combobox");
    setNaming(listNaming(target, id));
    return () => {
      target.removeAttribute("aria-autocomplete");
      target.removeAttribute("aria-haspopup");
      if (combobox) target.removeAttribute("role");
    };
  }, [target, id]);

  // The field's live ARIA: what it controls, and the option an arrow key chose.
  useEffect(() => {
    if (target === null) return;
    if (target.localName === "input") target.setAttribute("aria-expanded", String(openNow));
    if (openNow) target.setAttribute("aria-controls", `${id}-list`);
    else target.removeAttribute("aria-controls");
    const active =
      openNow && state.navigated && state.highlighted !== null ? `${id}-option-${idPart(state.highlighted)}` : null;
    if (active === null) target.removeAttribute("aria-activedescendant");
    else target.setAttribute("aria-activedescendant", active);
  }, [target, id, openNow, state.navigated, state.highlighted]);

  // The list floats under the match, and a press outside it and the field closes it.
  const panelApi = useRef<TriggerPanel | undefined>(undefined);
  useEffect(() => {
    panelApi.current ??= createTriggerPanel({
      isOpen: () => openRef.current,
      anchorOffset: () => session.anchorOffset(),
      field: () => fieldRef.current,
      rectAt: (offset) => editorRef.current?.rectAt(offset) ?? null,
      dismiss: (reason, event) => session.close(reason as TriggerOpenReason, event),
    });
    panelApi.current.sync(openNow ? panel : null);
  });
  useEffect(
    () => () => {
      panelApi.current?.dispose();
      panelApi.current = undefined;
      session.dispose();
    },
    [session],
  );

  const controllerApi = useMemo<TriggerMenuApi>(
    () => ({
      open: (options) => {
        session.openAt(options?.trigger);
      },
      close: () => session.close(),
      toggle: () => {
        if (openRef.current) session.close();
        else session.openAt();
      },
      isOpen: () => openRef.current,
      focus: () => fieldRef.current?.focus(),
      insert: (text: string) => session.insert(text),
    }),
    [session],
  );
  useControllerAttach(controller, controllerApi);

  const scope = useMemo<TriggerMenuCompoundScope>(
    () => ({
      id,
      state: openNow === state.open ? state : { ...state, open: openNow },
      statusText,
      naming,
      session,
      setField: setFieldNode,
      setPanel: setPanelNode,
    }),
    [id, state, openNow, statusText, naming, session],
  );

  return createElement(
    TriggerMenuScope.Provider,
    { value: scope },
    createElement(
      "div",
      {
        "data-slot": "trigger-menu",
        className,
        style,
        ref: (node: HTMLDivElement | null) => {
          if (typeof hostRef === "function") hostRef(node);
          else if (hostRef && typeof hostRef === "object") (hostRef as { current: unknown }).current = node;
        },
        ...element,
      },
      children,
    ),
  );
}

/** What a `TriggerMenuList` or `TriggerMenuContent` render function reads. */
export interface TriggerMenuListState {
  readonly items: readonly TriggerMenuDataItem[];
  readonly open: boolean;
  readonly trigger: string | null;
  readonly query: string;
  readonly argument: string | null;
  readonly status: TriggerLoadStatus;
}

const listState = (state: TriggerSessionState): TriggerMenuListState => ({
  items: state.items,
  open: state.open,
  trigger: state.char,
  query: state.query,
  argument: state.argument,
  status: state.status,
});

export function TriggerMenuContent({
  keepMounted,
  ...rest
}: ComponentPropsWithoutRef<"div"> & {
  /** Keeps the content in the page while the menu is closed. */
  readonly keepMounted?: boolean | undefined;
}): ReactNode {
  const scope = useContext(TriggerMenuScope);
  // The setter itself, so the element is never handed back on a state change.
  const ref = scope?.setPanel;
  if (scope !== null && !scope.state.open && keepMounted !== true) return null;
  return createElement("div", {
    "data-slot": "content",
    id: scope === null ? undefined : `${scope.id}-content`,
    // A press in the list keeps focus, the caret and the on-screen keyboard in the field.
    onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => event.preventDefault(),
    ...rest,
    ref,
  });
}

export function TriggerMenuList({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?: ReactNode | ((state: TriggerMenuListState) => ReactNode);
}): ReactNode {
  const scope = useContext(TriggerMenuScope);
  const content =
    typeof children === "function"
      ? children(scope === null ? listState(closedTriggerSession) : listState(scope.state))
      : children;
  return createElement(
    "div",
    {
      role: "listbox",
      "data-part": "list",
      id: scope === null ? undefined : `${scope.id}-list`,
      ...scope?.naming,
      ...rest,
    },
    content,
  );
}

export function TriggerMenuInput({
  render,
  ...props
}: ComponentPropsWithoutRef<"input"> & {
  readonly render?:
    | ReactElement
    | ((props: ComponentPropsWithoutRef<"input">) => ReactNode)
    | undefined;
}): ReactNode {
  const scope = useContext(TriggerMenuScope);
  // The setter itself, so the element is never handed back on a state change.
  const ref = scope?.setField;
  const inputProps: ComponentPropsWithoutRef<"input"> & {
    ref?: ((node: Element | null) => void) | undefined;
    "data-slot"?: string | undefined;
  } = { "data-slot": "trigger-menu-input", ...props, ref };
  if (render !== undefined) {
    if (typeof render === "function") return render(inputProps);
    if (isValidElement(render)) {
      return cloneElement(render as ReactElement<Record<string, unknown>>, {
        "data-part": "input",
        "data-slot": "trigger-menu-input",
        ...inputProps,
      });
    }
  }
  return createElement("input", { "data-part": "input", "data-slot": "trigger-menu-input", ...inputProps });
}

export function TriggerMenuItem({
  value = "",
  label: _label,
  disabled = false,
  onSelect,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "onSelect"> & {
  readonly value?: string | undefined;
  readonly label?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onSelect?:
    | ((value: string, details: { readonly insert: (text: string) => void }) => void)
    | undefined;
}): ReactNode {
  const scope = useContext(TriggerMenuScope);
  const highlighted = scope !== null && scope.state.highlighted === value;
  return createElement(
    "div",
    {
      role: "option",
      "data-part": "option",
      id: scope === null ? undefined : `${scope.id}-option-${idPart(value)}`,
      "aria-selected": highlighted ? "true" : "false",
      "aria-disabled": disabled ? "true" : undefined,
      "data-disabled": disabled ? "" : undefined,
      "data-highlighted": highlighted ? "" : undefined,
      onPointerMove: () => {
        if (!disabled) scope?.session.highlight(value);
      },
      onClick: (event: MouseEvent<HTMLDivElement>) => {
        if (!disabled) {
          onSelect?.(value, { insert: (text: string) => scope?.session.insert(text) });
          scope?.session.choose(value, event.nativeEvent);
        }
        onClick?.(event);
      },
      ...rest,
    },
    children,
  );
}

export function TriggerMenuEmpty({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly empty: boolean;
        readonly loading: boolean;
        readonly query: string;
        readonly count: number;
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(TriggerMenuScope);
  const session = scope?.session;
  // Rendering this part keeps the list open with no matches, so the session
  // hears that it is there.
  useEffect(() => session?.notifyEmptyPart(), [session]);
  const count = scope?.state.items.length ?? 0;
  const loading = scope?.state.status === "loading";
  const empty = count === 0 && !loading;
  const attrs = { "data-part": "empty", role: "status", "aria-live": "polite", "aria-atomic": "true", ...rest };
  if (typeof children === "function") {
    const content = children({ empty, loading, query: scope?.state.query ?? "", count });
    if (content === null || content === undefined || content === false) return null;
    return createElement("div", attrs, content);
  }
  return createElement("div", attrs, empty ? children : null);
}

export function TriggerMenuStatus({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly loading: boolean;
        readonly count: number;
        readonly query: string;
        readonly status: string;
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(TriggerMenuScope);
  const count = scope?.state.items.length ?? 0;
  const status = scope?.state.status ?? "idle";
  const loading = status === "loading";
  const content =
    typeof children === "function"
      ? children({ loading, count, query: scope?.state.query ?? "", status })
      : children === undefined
        ? (scope?.statusText ?? "")
        : children;
  return createElement(
    "div",
    { role: "status", "aria-live": "polite", "aria-atomic": "true", "data-part": "status", "data-slot": "trigger-menu-status", ...rest },
    content,
  );
}

export function TriggerMenuHint({ children, ...props }: ComponentPropsWithoutRef<"div">): ReactNode {
  const scope = useContext(TriggerMenuScope);
  const hint = scope?.state.hint ?? "";
  if (children === undefined && hint === "") return null;
  return createElement("div", { "data-part": "hint", "aria-hidden": "true", ...props }, children ?? hint);
}

export function TriggerMenuGroup({
  children,
  ...rest
}: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "group", "data-part": "group", "data-slot": "trigger-menu-group", ...rest }, children);
}
export function TriggerMenuGroupLabel(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { "data-part": "label", "data-scope": "group", "data-slot": "trigger-menu-group-label", ...props });
}
export function TriggerMenuItemIcon({
  mirror,
  ...props
}: ComponentPropsWithoutRef<"span"> & {
  /** Marks the icon `data-mirror`, for a stylesheet that flips it in right-to-left text. */
  readonly mirror?: boolean | undefined;
}): ReactNode {
  return createElement("span", {
    "data-part": "icon",
    "aria-hidden": "true",
    ...(mirror === true ? { "data-mirror": "" } : {}),
    ...props,
  });
}
export function TriggerMenuSeparator(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "separator", "data-part": "separator", ...props });
}

/** Renders this list's data with its own parts, for custom layouts. */
export function TriggerMenuItems({ items }: { readonly items: readonly ListDataItem[] }) {
  return ListItems({
    items,
    parts: {
      Item: TriggerMenuItem,
      Group: TriggerMenuGroup,
      GroupLabel: TriggerMenuGroupLabel,
      Separator: TriggerMenuSeparator,
    } satisfies ListParts,
  });
}

// Compatibility names for this entry.
export * from "./compat/trigger-menu";
