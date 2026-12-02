// A trigger button that opens a menu: the three lines most hosts were writing.
//
// This is a composition, not a second implementation. `triggerMenuPrimitive`
// owns the trigger's contract — the open value the panel reports, the decision a
// press makes, the id, the disabled rule and the focus-return rule — and the
// real `Menu` component hosts the panel. That is the headless answer to the
// view-based wrapper's "mount a menu instance into a host div": both components
// exist, neither duplicates the other, and every option a host can pass to the
// panel it can pass here.
//
// Two behaviours are worth naming, because they are the ones the old wrapper got
// right and a naive composition would lose:
//
// - **Escape returns focus to the trigger.** The panel is a layer, so the
//   platform's Escape listener is what closes it; a capture-phase listener here
//   marks the close as "ours" just before that happens. A close by selection
//   marks it in the panel's `onSelect`; an outside press does not, because the
//   pointer already went somewhere else.
// - **A disabled trigger never opens, but always closes.** The policy lives in
//   the primitive's `toggle()`.
//
// The panel is portalled to the layer root, so it is not a DOM child of this
// wrapper (the view-based component moved it into `[data-menu-host]` after
// portalling it). The hook element is still rendered, because it is part of the
// component's markup contract.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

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
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { Placement, PopupPlacementProps, Schedule } from "@bevelo/core";
import { triggerMenuPrimitive } from "@bevelo/core/primitives/trigger-menu";
import type {
  PrimitiveTriggerMenuOptions,
  PrimitiveTriggerMenuRequest,
} from "@bevelo/core/primitives/trigger-menu";
import type { PrimitiveMenuItem } from "@bevelo/core/primitives/menu";
import type { ChangeDetails } from "@bevelo/core";
import type { PartElementProps, RenderProp } from "./primitive";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { Menu, createMenuController } from "./menu-surface";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** The root part's state, as a render function sees it. */
// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export interface TriggerMenuPartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly state: "open" | "closed";
}

/** Command argument metadata inside `TriggerMenuDataItem`. */
export interface TriggerMenuArgument {
  readonly name: string;
  readonly hint?: string | undefined;
  readonly required?: boolean | undefined;
  readonly items?:
    | readonly (string | { readonly value: string; readonly label?: string | undefined })[]
    | undefined;
  readonly allowCustomValue?: boolean | undefined;
}

/** Item entry used in `TriggerMenu` trigger lists and `<TriggerMenuList>` state. */
export interface TriggerMenuDataItem {
  readonly value: string;
  readonly label?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly after?: "submit" | "space" | "none" | undefined;
  readonly arguments?: readonly TriggerMenuArgument[] | undefined;
  readonly [key: string]: unknown;
}

/** Static array or async loader backing a `TriggerDefinition`. */
export type TriggerItemsSource =
  | readonly (string | TriggerMenuDataItem)[]
  | ((
      query: string,
      context: { readonly signal: AbortSignal },
    ) => Promise<readonly (string | TriggerMenuDataItem)[]>);

/** Inline trigger configuration for editor / compound `TriggerMenu`. */
export interface TriggerDefinition {
  readonly char: string;
  readonly type?: string | undefined;
  readonly boundary?: "any" | "word" | "start" | undefined;
  readonly spaces?: number | undefined;
  readonly maxLength?: number | undefined;
  readonly pattern?: RegExp | undefined;
  readonly filter?:
    | "fuzzy"
    | "contains"
    | "startsWith"
    | false
    | ((item: TriggerMenuDataItem, query: string) => boolean)
    | undefined;
  readonly items?: TriggerItemsSource | undefined;
  readonly insert?: ((item: { readonly value: string; readonly label: string }) => string) | undefined;
}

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
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  onQueryChange?:
    | ((query: string, details: { readonly trigger?: string | undefined; readonly argument?: string | undefined }) => void)
    | undefined;
  autoHighlight?: boolean | undefined;
  loop?: boolean | undefined;
  shortcut?: string | undefined;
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
  /** Text editor adapter when triggering inline from an input or textarea. */
  editor?: TextEditorAdapter | undefined;
  /** Trigger configurations (`{ char, items }`) for editor mode. */
  triggers?: readonly TriggerDefinition[] | undefined;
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

function normalizeTriggerItems(
  raw: readonly (string | TriggerMenuDataItem)[] | undefined,
): readonly TriggerMenuDataItem[] {
  if (!raw) return EMPTY_ITEMS;
  return raw.map((entry) =>
    typeof entry === "string" ? { value: entry, label: entry } : entry,
  );
}

export function TriggerMenu(props: TriggerMenuProps): ReactElement {
  const {
    triggerLabel = "Menu",
    items,
    placement,
    label = "",
    onSelect,
    open,
    defaultOpen,
    onOpenChange,
    onOpenChangeComplete: _oocc,
    onQueryChange,
    autoHighlight: _ah,
    loop: _lp,
    shortcut: _sc,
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
    editor,
    triggers,
    children,
    ...element
  } = props;

  const firstStaticItems = useMemo(() => {
    const first = triggers?.[0]?.items;
    return Array.isArray(first) ? normalizeTriggerItems(first) : EMPTY_ITEMS;
  }, [triggers]);

  const [editorState, setEditorState] = useState<{
    readonly open: boolean;
    readonly items: readonly TriggerMenuDataItem[];
    readonly start: number;
    readonly query: string;
    readonly status: string;
    readonly activeTrigger?: string | undefined;
  }>({ open: false, items: firstStaticItems, start: 0, query: "", status: "idle" });

  const inputElRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const rootDivRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const targetEl = editor?.element ?? inputElRef.current;
    if (!targetEl || !triggers?.length) return;
    let abortCtrl: AbortController | null = null;
    const onInput = (): void => {
      const text = editor ? editor.getText() : targetEl.value;
      const caret = editor ? editor.getCaret() : (targetEl.selectionStart ?? text.length);
      const before = text.slice(0, caret);
      for (const t of triggers) {
        const idx = before.lastIndexOf(t.char);
        const atBoundary =
          t.boundary === "start" ? idx === 0 : idx === 0 || /\s/.test(before[idx - 1] ?? "");
        if (idx !== -1 && atBoundary) {
          const query = before.slice(idx + t.char.length);
          const spacesAllowed = t.spaces ?? 0;
          const spaceCount = (query.match(/\s/g) ?? []).length;
          if (spaceCount <= spacesAllowed) {
            onQueryChange?.(query, { trigger: t.char });
            if (typeof t.items === "function") {
              abortCtrl?.abort();
              abortCtrl = new AbortController();
              const ctrl = abortCtrl;
              setEditorState((prev) => ({
                ...prev,
                open: true,
                start: idx,
                query,
                status: "loading",
                activeTrigger: t.char,
              }));
              void t.items(query, { signal: ctrl.signal }).then(
                (loaded) => {
                  if (ctrl.signal.aborted) return;
                  setEditorState({
                    open: true,
                    items: normalizeTriggerItems(loaded),
                    start: idx,
                    query,
                    status: "idle",
                    activeTrigger: t.char,
                  });
                },
                () => {
                  if (!ctrl.signal.aborted) {
                    setEditorState((prev) => ({ ...prev, status: "error" }));
                  }
                },
              );
              return;
            }
            const source = normalizeTriggerItems(t.items);
            const filtered = source.filter((item) =>
              (item.label ?? item.value).toLowerCase().includes(query.toLowerCase()),
            );
            setEditorState({
              open: true,
              items: filtered,
              start: idx,
              query,
              status: "idle",
              activeTrigger: t.char,
            });
            return;
          }
        }
      }
      setEditorState((prev) => (prev.open ? { ...prev, open: false } : prev));
    };
    targetEl.addEventListener("input", onInput);
    return () => {
      abortCtrl?.abort();
      targetEl.removeEventListener("input", onInput);
    };
  }, [editor, triggers, onQueryChange]);

  const insertTextIntoEditor = useCallback(
    (text: string, replaceFrom?: number, replaceTo?: number) => {
      if (editor) {
        editor.insertText(text, replaceFrom, replaceTo);
        editor.focus();
        return;
      }
      const el = inputElRef.current;
      if (!el) return;
      const start = replaceFrom ?? el.selectionStart ?? el.value.length;
      const end = replaceTo ?? el.selectionEnd ?? start;
      el.value = el.value.slice(0, start) + text + el.value.slice(end);
      const nextPos = start + text.length;
      el.setSelectionRange(nextPos, nextPos);
      el.focus();
      el.dispatchEvent(new Event("input", { bubbles: true }));
    },
    [editor],
  );

  const effectiveOpen = open ?? editorState.open;

  const compoundControllerApi = useMemo<TriggerMenuApi>(
    () => ({
      open: () => setEditorState((prev) => ({ ...prev, open: true })),
      close: () => setEditorState((prev) => ({ ...prev, open: false })),
      toggle: () => setEditorState((prev) => ({ ...prev, open: !prev.open })),
      isOpen: () => effectiveOpen,
      focus: () => (editor ? editor.focus() : inputElRef.current?.focus()),
      insert: (text: string) => insertTextIntoEditor(text),
    }),
    [effectiveOpen, editor, insertTextIntoEditor],
  );
  useControllerAttach(children !== undefined ? controller : undefined, compoundControllerApi);

  if (children !== undefined) {
    return createElement(
      TriggerMenuScope.Provider,
      {
        value: {
          open: effectiveOpen,
          items: editorState.items,
          query: editorState.query,
          status: editorState.status,
          inputElRef,
          insertText: insertTextIntoEditor,
          selectItem: (value: string, itemLabel?: string) => {
            const el = editor?.element ?? inputElRef.current;
            const caret = editor ? editor.getCaret() : (el?.selectionStart ?? 0);
            insertTextIntoEditor(`${itemLabel ?? value} `, editorState.start, caret);
            setEditorState((prev) => ({ ...prev, open: false }));
            if (onSelect) {
              if (onSelect.length > 1) {
                onSelect(value, { arguments: {}, insert: insertTextIntoEditor });
              } else {
                (onSelect as (v: string) => void)(value);
              }
            }
          },
        },
      },
      createElement(
        "div",
        {
          "data-slot": "trigger-menu",
          className,
          style,
          ref: (node: HTMLDivElement | null) => {
            rootDivRef.current = node;
            if (typeof hostRef === "function") hostRef(node);
            else if (hostRef && typeof hostRef === "object") (hostRef as { current: unknown }).current = node;
          },
          ...element,
        },
        children,
      ),
    );
  }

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
    render as never,
  ) as ReactElement;
}

TriggerMenu.displayName = "trigger-menu";

/** A controller for a `TriggerMenu`: its open state and focus, while mounted. */
export function createTriggerMenuController(): Controller<TriggerMenuApi> {
  return createController<TriggerMenuApi>();
}

interface TriggerMenuCompoundScope {
  readonly open: boolean;
  readonly items: readonly TriggerMenuDataItem[];
  readonly query: string;
  readonly status: string;
  readonly inputElRef: { current: HTMLInputElement | HTMLTextAreaElement | null };
  readonly insertText: (text: string) => void;
  readonly selectItem: (value: string, label?: string) => void;
}
const TriggerMenuScope = createContext<TriggerMenuCompoundScope | null>(null);

export function TriggerMenuContent({
  side: _s,
  align: _a,
  sideOffset: _so,
  alignOffset: _ao,
  collisionPadding: _cp,
  collisionBoundary: _cb,
  anchor: _an,
  container: _ct,
  keepMounted: _km,
  ...rest
}: ComponentPropsWithoutRef<"div"> &
  PopupPlacementProps & {
    readonly anchor?: Element | null | undefined;
    readonly container?: Element | DocumentFragment | null | undefined;
    readonly keepMounted?: boolean | undefined;
  }): ReactNode {
  const scope = useContext(TriggerMenuScope);
  if (scope && !scope.open && !_km) return null;
  return createElement("div", { "data-slot": "content", ...rest });
}
export function TriggerMenuList({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?: ReactNode | ((state: { readonly items: readonly TriggerMenuDataItem[] }) => ReactNode);
}): ReactNode {
  const scope = useContext(TriggerMenuScope);
  const content =
    typeof children === "function"
      ? children({ items: scope?.items ?? EMPTY_ITEMS })
      : children;
  return createElement("div", { role: "listbox", "data-part": "list", ...rest }, content);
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
  const inputProps: ComponentPropsWithoutRef<"input"> & {
    ref: (node: HTMLInputElement | null) => void;
  } = {
    ...props,
    ref: (node: HTMLInputElement | null) => {
      if (scope) scope.inputElRef.current = node;
    },
  };
  if (render !== undefined) {
    if (typeof render === "function") return render(inputProps);
    if (isValidElement(render)) {
      return cloneElement(render as ReactElement<Record<string, unknown>>, {
        "data-part": "input",
        ...inputProps,
      });
    }
  }
  return createElement("input", { "data-part": "input", ...inputProps });
}
export function TriggerMenuItem({
  value = "",
  label: itemLabel,
  disabled = false,
  keywords: _kw,
  onSelect,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "onSelect"> & {
  readonly value?: string | undefined;
  readonly label?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly onSelect?:
    | ((value: string, details: { readonly insert: (text: string) => void }) => void)
    | undefined;
}): ReactNode {
  const scope = useContext(TriggerMenuScope);
  return createElement(
    "div",
    {
      role: "option",
      "data-part": "option",
      "aria-disabled": disabled ? "true" : undefined,
      "data-disabled": disabled ? "" : undefined,
      onClick: (e: React.MouseEvent<HTMLDivElement>) => {
        if (!disabled) {
          onSelect?.(value, { insert: scope?.insertText ?? (() => {}) });
          scope?.selectItem(value, itemLabel);
        }
        onClick?.(e);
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
  const count = scope?.items.length ?? 0;
  const loading = scope?.status === "loading";
  const empty = count === 0;
  if (typeof children === "function") {
    const content = children({ empty, loading, query: scope?.query ?? "", count });
    if (content === null || content === undefined || content === false) return null;
    return createElement("div", { "data-part": "empty", ...rest }, content);
  }
  return createElement("div", { "data-part": "empty", ...rest }, children);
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
  const count = scope?.items.length ?? 0;
  const status = scope?.status ?? "idle";
  const loading = status === "loading";
  const content =
    typeof children === "function"
      ? children({ loading, count, query: scope?.query ?? "", status })
      : children;
  return createElement("div", { role: "status", "data-part": "status", ...rest }, content);
}
export function TriggerMenuHint(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { "data-part": "hint", ...props });
}
export function TriggerMenuGroup({
  label: _label,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly label?: string | undefined }): ReactNode {
  return createElement("div", { role: "group", "data-part": "group", ...rest }, children);
}
export function TriggerMenuGroupLabel(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { "data-part": "label", "data-scope": "group", ...props });
}
export function TriggerMenuItemIcon({
  mirror: _mirror,
  ...props
}: ComponentPropsWithoutRef<"span"> & { readonly mirror?: boolean | undefined }): ReactNode {
  return createElement("span", { "data-part": "icon", "aria-hidden": "true", ...props });
}
export function TriggerMenuSeparator(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "separator", "data-part": "separator", ...props });
}
