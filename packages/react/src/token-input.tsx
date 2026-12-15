/**
 * @stable
 */
import {
  createContext,
  createElement,
  Fragment,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { nodeText } from "./compound-helpers";
import { FieldContext } from "./field-context";
import { tokenInputPrimitive } from "@bevelo/core/primitives/token-input";
import type {
  PrimitiveToken,
  PrimitiveTokenInputApi,
  PrimitiveTokenInputOptions,
  PrimitiveTokenInputState,
} from "@bevelo/core/primitives/token-input";
import {
  createTokenEditor,
  renderTokenViewHtml,
  segmentsFromText,
  segmentsLabel,
  segmentsToText,
  segmentTokens,
} from "@bevelo/core";
import type {
  SegmentToken,
  TokenDeletion,
  TokenEditor,
  TokenSegment,
  TokenSegmentCodec,
  TokenSegments,
  TokenValueChangeDetails,
} from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { useTextControlProps } from "./text-control";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import { TriggerEditorContext, TriggerTokenContext } from "./trigger-field-context";
import type { TriggerSessionEditor, TriggerTokenSink } from "@bevelo/core/trigger-session";
import { diffText } from "@bevelo/core/trigger-session";

// The headless path for a token input.
//
// The primitive owns the token list's consequences (the report, the add and remove
// rules, the duplicate refusal), the chip tab stop and its movement, the listbox
// (open, highlight, the Enter/Escape/arrow rules) and every attribute. This wrapper
// owns every element and the two DOM moves the kernel cannot make: focusing the chip
// the primitive made the tab stop, and focusing the field after a chip is removed.
//
// `onChange` reports the next token list; the host owns what
// follows, so a refused token never appears on its own.
//
// With composed children the field is one contenteditable editor holding text
// and tokens inline. Core's token editor owns its children, the value, the
// history and every edit; this wrapper renders the editor element, portals each
// token's content into the host core made for it, and hands the editor to a
// trigger menu inside.

/** Structured token segment stored inside `TokenInputValue`. */
export type Token = SegmentToken;

/** Mixed plain text and token segments for compound `TokenInput`. */
export type TokenInputSegment = TokenSegment;
export type TokenInputValue = TokenSegments;

/** Custom serializer/parser pair for converting tokens to and from plain text. */
export type TokenCodec<Value = Token> = TokenSegmentCodec<Value>;

/** Imperative handle attached to a mounted `TokenInput`. */
export type TokenInputApi = PrimitiveTokenInputApi & {
  getValue(): TokenInputValue;
  getLabel(): string;
  /** Inserts text or a token. A number is an offset, where a token counts as one. */
  insert(
    segment: Token | string,
    options?: {
      readonly at?: "start" | "end" | "caret" | number | undefined;
      readonly resolve?: Promise<unknown> | undefined;
    },
  ): void;
  updateToken(id: string, patch: Partial<Token>): void;
  removeToken(id: string): void;
  undo(): void;
  redo(): void;
  clear(): void;
  focus(): void;
};

/** What `TokenInput`'s compound mode reports with each change. */
export type TokenInputChangeDetails = TokenValueChangeDetails;

type TokenInputSharedProps = {
  /** Controlled input text. Left out, the field keeps its own copy. */
  inputValue?: string | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Accessible name of the field. */
  label?: string | undefined;
  placeholder?: string | undefined;
  /** Candidate labels for the suggestion listbox. */
  suggestions?: readonly string[] | undefined;
  /** Reports the input text on every edit. */
  onInput?: ((value: string) => void) | undefined;
  /** Reports the same text as `onInput`, for hosts that only want the query. */
  onQueryChange?: ((query: string) => void) | undefined;
  /** Optional imperative controller for the token input. */
  controller?: Controller<TokenInputApi> | undefined;
  /** Submit handler when triggered by Enter or shortcut. */
  onSubmit?: ((value: TokenInputValue) => void) | undefined;
  /** The key that submits: a plain Enter, or Mod+Enter, where a plain Enter starts a new line. */
  submitShortcut?: "enter" | "mod+enter" | undefined;
  /** Custom token renderer. */
  renderToken?: ((token: Token) => ReactNode) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | { current: unknown } | null | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** A token list the host owns, rendered by the component itself. */
type TokenInputListProps = TokenInputSharedProps & {
  /** The committed tokens; the host owns this list. */
  tokens?: readonly PrimitiveToken[] | undefined;
  value?: undefined;
  defaultValue?: undefined;
  children?: undefined;
  /** Reports the next token list. */
  onChange?: ((tokens: readonly PrimitiveToken[]) => void) | undefined;
};

/** Mixed text and token segments, rendered from composed parts. */
type TokenInputSegmentsProps = TokenInputSharedProps & {
  tokens?: undefined;
  /** Controlled mixed text/token segments. */
  value?: TokenInputValue | undefined;
  /** Uncontrolled initial mixed string/token segments. */
  defaultValue?: TokenInputValue | undefined;
  children: ReactNode;
  /** Reports the next segments and why they changed. */
  onChange?: ((value: TokenInputValue, details: TokenInputChangeDetails) => void) | undefined;
  /** Text format for tokens in the form value, the clipboard and a paste. Without it, tokens post their labels. */
  codec?: TokenCodec | undefined;
  /** The form field the value posts under, as codec text. */
  name?: string | undefined;
  /** The id of the form the value belongs to and the submit shortcut submits. */
  form?: string | undefined;
  /** What one Backspace or Delete next to a token does: remove it, select it first, or turn it back into its text. */
  tokenDeletion?: TokenDeletion | undefined;
  /** What plain text a copy writes: the codec text, or the labels people read. */
  copy?: "codec" | "label" | undefined;
};

/** Props for `TokenInput`. Composed children switch it to mixed text/token segments. */
export type TokenInputProps = TokenInputListProps | TokenInputSegmentsProps;

type TokenHandle = HeadlessHandle<
  PrimitiveTokenInputOptions,
  PrimitiveTokenInputState,
  PrimitiveTokenInputApi
>;

const NO_TOKENS: readonly PrimitiveToken[] = [];
const NO_SUGGESTIONS: readonly string[] = [];

/** One committed chip: its label and its remove button. */
function TokenChip(props: {
  readonly handle: TokenHandle;
  readonly index: number;
  readonly label: string;
}): ReactNode {
  const { handle, index, label } = props;
  const remove = usePart(
    handle,
    "input-token-remove",
    { children: "\u00d7" },
    undefined,
    { index },
  );
  return usePart(
    handle,
    "input-token",
    {
      children: createElement(
        Fragment,
        null,
        createElement("span", { "data-token-label": "" }, label),
        remove,
      ),
    },
    undefined,
    { index },
  );
}

/** One suggestion row; the primitive shows it only while the listbox is open. */
function TokenOption(props: { readonly handle: TokenHandle; readonly index: number }): ReactNode {
  const { handle, index } = props;
  const option = handle.api.visibleOptions()[index];
  return usePart(handle, "option", { children: option }, undefined, { index });
}

/** Parses plain text into `TokenInputValue` segments using a `TokenCodec` or delimiter. */
export function fromText(text: string, separatorOrCodec: string | TokenCodec = ","): TokenInputValue {
  return segmentsFromText(text, separatorOrCodec);
}

/** Formats `TokenInputValue` (or `PrimitiveToken[]`) back into plain text. */
export function toText(
  tokens: TokenInputValue | readonly PrimitiveToken[],
  separatorOrCodec: string | TokenCodec = "",
): string {
  return segmentsToText(tokens, separatorOrCodec);
}

/** Human-readable text from either tokens or mixed string/token segments. */
export function toLabel(value: TokenInputValue | readonly PrimitiveToken[] | string): string {
  return segmentsLabel(value);
}


/** Creates an imperative controller for a `TokenInput`. */
export function createTokenInputController(): Controller<TokenInputApi> {
  return createController<TokenInputApi>();
}

type TokenCompoundContextValue = {
  readonly store: TokenEditor;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly setEditor: (node: HTMLElement | null) => void;
};
const TokenCompoundContext = /* @__PURE__ */ createContext<TokenCompoundContextValue | null>(null);
const TokenItemContext = /* @__PURE__ */ createContext<Token | null>(null);

/** The default content of one token: its label and a remove button. */
function DefaultToken(): ReactNode {
  const token = useContext(TokenItemContext);
  return createElement(TokenInputToken, null, token?.label, createElement(TokenInputTokenRemove));
}

/** The editor as a trigger menu reads and writes it: offsets count a token as one. */
function triggerEditorOf(store: TokenEditor, element: HTMLElement | null): TriggerSessionEditor {
  return {
    element: element ?? undefined,
    textBefore: (length) => store.textBefore(length),
    caret: () => {
      const selection = store.selection();
      return store.focused() && selection !== null && selection.start === selection.end ? selection.end : null;
    },
    rectAt: (offset) => store.rectAt(offset),
    replace: (range, text) => {
      store.replace(range, text);
    },
    subscribe: (listener) =>
      store.onChange((change) => {
        if (change.type === "selection") listener(change);
        else listener({ type: "input", ...diffText(change.before, change.after), user: change.user });
      }),
    composing: () => store.composing(),
    submit: () => store.submit(),
    focus: () => element?.focus(),
  };
}

function TokenInputCompound(props: TokenInputSegmentsProps): ReactElement {
  const {
    value: _value,
    defaultValue,
    inputValue: _iv,
    disabled = false,
    readOnly = false,
    label = "",
    placeholder: _pl,
    suggestions: _sg,
    tokens: _tk,
    onChange: _onChange,
    onInput: _oi,
    onQueryChange: _oqc,
    controller,
    onSubmit: _onSubmit,
    renderToken,
    children,
    className,
    style,
    render: _rd,
    ref,
    codec: _codec,
    name,
    form,
    submitShortcut: _submitShortcut,
    tokenDeletion: _tokenDeletion,
    copy: _copy,
    ...element
  } = props;

  const latest = useRef(props);
  latest.current = props;
  const [store] = useState(() =>
    createTokenEditor({ defaultValue, read: () => latest.current, customContent: () => true }),
  );
  useSyncExternalStore(store.subscribe, store.version, store.version);
  const [editorNode, setEditor] = useState<HTMLElement | null>(null);

  // A controlled value the owner set shows once React has committed it.
  useLayoutEffect(() => store.sync());
  useLayoutEffect(() => (editorNode === null ? undefined : store.bind(editorNode)), [store, editorNode]);

  // The form value follows every change at once, so a submit right after an edit posts it.
  const formRef = useRef<HTMLInputElement | null>(null);
  useLayoutEffect(() => {
    const write = () => {
      const field = formRef.current;
      if (field !== null && field.value !== store.text()) field.value = store.text();
    };
    write();
    return store.subscribe(write);
  }, [store]);

  const controllerApi = useMemo<TokenInputApi>(
    () => ({
      tokens: () => segmentTokens(store.value()).map((token) => ({ id: token.id ?? token.value, label: token.label })),
      inputValue: () => store.label(),
      visibleOptions: () => [],
      activeIndex: () => -1,
      isOpen: () => false,
      open: () => {},
      close: () => {},
      next: () => {},
      prev: () => {},
      add: (text: string) => {
        store.insert({ type: "token", value: text, label: text });
      },
      remove: (id: string) => {
        store.removeToken(id);
      },
      setInput: () => {},
      setFocus: () => {},
      stepFocus: () => {},
      edgeFocus: () => {},
      focusId: () => "",
      listboxId: () => "",
      getValue: () => store.value(),
      getLabel: () => store.label(),
      insert: (segment, options) => {
        store.insert(segment, options);
      },
      updateToken: (id, patch) => {
        store.updateToken(id, patch);
      },
      removeToken: (id) => {
        store.removeToken(id);
      },
      undo: () => {
        store.undo();
      },
      redo: () => {
        store.redo();
      },
      clear: () => {
        store.clear();
      },
      focus: () => store.focus(),
    }),
    [store],
  );
  useControllerAttach(controller, controllerApi);

  const context = useMemo<TokenCompoundContextValue>(
    () => ({ store, disabled, readOnly, setEditor }),
    [store, disabled, readOnly],
  );
  const triggerEditor = useMemo(() => triggerEditorOf(store, editorNode), [store, editorNode]);

  // A trigger menu's choice becomes a token over its match, then a space. A
  // pending choice settles into the token or, rejected, removes it.
  const insertChosen = useCallback<TriggerTokenSink>(
    (token, { range, resolve }) => {
      store.replace(
        range,
        { type: token.type ?? "token", value: token.value, label: token.label, data: { trigger: token.trigger } },
        resolve === undefined ? {} : { resolve },
      );
    },
    [store],
  );

  const portals = store
    .hosts()
    .map(({ id, token, content }) =>
      createPortal(
        createElement(TokenItemContext.Provider, { value: token }, renderToken ? renderToken(token) : createElement(DefaultToken)),
        content,
        id,
      ),
    );

  return createElement(
    TokenCompoundContext.Provider,
    { value: context },
    createElement(
      TriggerTokenContext.Provider,
      { value: insertChosen },
      createElement(
        TriggerEditorContext.Provider,
        { value: triggerEditor },
        createElement(
          "div",
          {
            role: "group",
            "data-slot": "token-input",
            "aria-label": label || undefined,
            "aria-disabled": disabled ? "true" : undefined,
            "aria-readonly": readOnly ? "true" : undefined,
            "data-disabled": disabled ? "" : undefined,
            "data-readonly": readOnly ? "" : undefined,
            className,
            style,
            ref: ref as Ref<HTMLDivElement>,
            ...element,
          },
          children,
          portals,
          name === undefined
            ? null
            : createElement("input", {
                ref: formRef,
                type: "hidden",
                name,
                form,
                disabled: disabled || undefined,
                defaultValue: store.text(),
              }),
        ),
      ),
    ),
  );
}

export function TokenInput(props: TokenInputProps): ReactElement {
  if (props.children !== undefined && props.tokens === undefined) {
    return createElement(TokenInputCompound, props);
  }

  const {
    tokens = NO_TOKENS,
    value: _v,
    defaultValue: _dv,
    inputValue,
    disabled = false,
    readOnly: _ro,
    label = "",
    placeholder = "",
    suggestions = NO_SUGGESTIONS,
    onChange,
    onInput,
    onQueryChange,
    controller,
    onSubmit: _onSubmit,
    renderToken: _renderToken,
    children: _ch,
    className,
    style,
    render,
    ref,
    ...element
  } = props as TokenInputListProps;

  // The host owns the list, so every edit (typed, removed or from the controller)
  // is a report; the lists reported over stack up for `undo` to report back, and
  // the lists undone stack up for `redo`.
  const latest = useRef({ tokens, onChange, disabled });
  latest.current = { tokens, onChange, disabled };
  const history = useRef<(readonly PrimitiveToken[])[]>([]);
  const future = useRef<(readonly PrimitiveToken[])[]>([]);
  const reportTokens = useCallback((next: readonly PrimitiveToken[]) => {
    history.current = [...history.current.slice(-49), latest.current.tokens];
    future.current = [];
    latest.current.onChange?.(next);
  }, []);
  const handle = usePrimitive(tokenInputPrimitive, {
    tokens,
    disabled,
    label,
    placeholder,
    suggestions,
    onChange: reportTokens,
    ...(inputValue === undefined ? {} : { inputValue }),
    ...(onInput === undefined ? {} : { onInput }),
    ...(onQueryChange === undefined ? {} : { onQueryChange }),
  });
  const editorRef = useRef<HTMLInputElement | null>(null);
  const controllerApi = useMemo<TokenInputApi>(() => {
    const edit = (
      change: (current: readonly PrimitiveToken[]) => readonly PrimitiveToken[],
    ): void => {
      if (!latest.current.disabled) reportTokens(change(latest.current.tokens));
    };
    return {
      ...handle.api,
      getValue: () =>
        handle.api.tokens().map((t) => ({ id: t.id, type: "token", value: t.id, label: t.label })),
      getLabel: () => handle.api.tokens().map((t) => t.label).join(", "),
      insert: (segment, options) => {
        const tagged: Token =
          typeof segment === "string" ? { type: "token", value: segment, label: segment } : segment;
        const token = { id: tagged.id ?? tagged.value, label: tagged.label };
        edit((current) => {
          const at = options?.at;
          const index =
            at === "start"
              ? 0
              : typeof at === "number"
                ? Math.max(0, Math.min(at, current.length))
                : current.length;
          return [...current.slice(0, index), token, ...current.slice(index)];
        });
      },
      updateToken: (id, patch) =>
        edit((current) =>
          current.map((token) =>
            token.id === id ? { id: patch.id ?? token.id, label: patch.label ?? token.label } : token,
          ),
        ),
      removeToken: (id) => edit((current) => current.filter((token) => token.id !== id)),
      undo: () => {
        const previous = history.current.at(-1);
        if (previous === undefined || latest.current.disabled) return;
        history.current = history.current.slice(0, -1);
        future.current = [...future.current, latest.current.tokens];
        latest.current.onChange?.(previous);
      },
      redo: () => {
        const next = future.current.at(-1);
        if (next === undefined || latest.current.disabled) return;
        future.current = future.current.slice(0, -1);
        history.current = [...history.current, latest.current.tokens];
        latest.current.onChange?.(next);
      },
      clear: () => edit(() => []),
      focus: () => editorRef.current?.focus(),
    };
  }, [handle.api, reportTokens]);
  useControllerAttach(controller, controllerApi);

  const chips = usePart(handle, "chips", {
    children: tokens.map((token, index) =>
      createElement(TokenChip, {
        key: token.id,
        handle,
        index,
        label: token.label,
      }),
    ),
  });

  const editor = usePart(handle, "input-editor", { ref: editorRef, ...useTextControlProps(inputValue) });
  const visibleCount = handle.api.visibleOptions().length;
  const listbox = usePart(handle, "listbox", {
    children: Array.from({ length: visibleCount }, (_unused, index) =>
      createElement(TokenOption, { key: index, handle, index }),
    ),
  });

  return usePart(
    handle,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, chips, editor, listbox),
    },
    render,
  ) as ReactElement;
}

TokenInput.displayName = "token-input";


const EDITOR_STYLE: CSSProperties = { whiteSpace: "pre-wrap", overflowWrap: "anywhere" };

/** Props for `TokenInputEditor`: a div's props, without children, which the token editor owns. */
export type TokenInputEditorProps = Omit<ComponentPropsWithoutRef<"div">, "children" | "dangerouslySetInnerHTML"> & {
  /** Shown while the editor is empty, through `aria-placeholder` and `data-empty`. */
  placeholder?: string | undefined;
};

/**
 * The editable text: a contenteditable element whose children the token editor
 * owns. Style the placeholder through `[data-empty]` and `aria-placeholder`.
 */
export function TokenInputEditor(props: TokenInputEditorProps): ReactNode {
  const { placeholder, style, onKeyDown, onKeyDownCapture, onPaste, onPasteCapture, ...rest } = props;
  const ctx = useContext(TokenCompoundContext);
  const field = useContext(FieldContext);
  const store = ctx?.store;
  useSyncExternalStore(store?.subscribe ?? noSubscribe, store?.version ?? noVersion, store?.version ?? noVersion);
  // The first value as markup, so a server render shows it. React never
  // touches it again; the token editor takes the children over on mount.
  const [html] = useState(() => ({ __html: store === undefined ? "" : renderTokenViewHtml(store.value()) }));
  const disabled = ctx?.disabled === true;
  const readOnly = ctx?.readOnly === true;
  const empty = store === undefined || store.value().length === 0;
  return createElement("div", {
    role: "textbox",
    "aria-multiline": "true",
    contentEditable: disabled ? "false" : "true",
    suppressContentEditableWarning: true,
    suppressHydrationWarning: true,
    "aria-placeholder": placeholder,
    // A label's `for` cannot name a div, so the editor refers to its field's label.
    "aria-labelledby": rest["aria-label"] === undefined ? field?.api.labelId() : undefined,
    "aria-describedby": field?.api.describedBy() || undefined,
    "aria-disabled": disabled ? "true" : undefined,
    "aria-readonly": readOnly ? "true" : undefined,
    "data-empty": empty ? "" : undefined,
    "data-disabled": disabled ? "" : undefined,
    "data-readonly": readOnly ? "" : undefined,
    "data-slot": "token-input-editor",
    "data-part": "input-editor",
    style: style === undefined ? EDITOR_STYLE : { ...EDITOR_STYLE, ...style },
    ...rest,
    // The token editor listens on the element itself, ahead of React's bubble
    // handlers. Capturing lets a host prevent a key or a paste before it acts.
    onKeyDownCapture: (event: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDownCapture?.(event);
      onKeyDown?.(event);
    },
    onPasteCapture: (event: React.ClipboardEvent<HTMLDivElement>) => {
      onPasteCapture?.(event);
      onPaste?.(event);
    },
    ref: ctx?.setEditor,
    dangerouslySetInnerHTML: html,
  });
}

const noSubscribe = (): (() => void) => () => {};
const noVersion = (): number => 0;

/** One token's element; inside `renderToken` it carries the token's type, id and state. */
export function TokenInputToken({ children, ...rest }: ComponentPropsWithoutRef<"span">): ReactNode {
  const token = useContext(TokenItemContext);
  const ctx = useContext(TokenCompoundContext);
  const store = ctx?.store;
  useSyncExternalStore(store?.subscribe ?? noSubscribe, store?.version ?? noVersion, store?.version ?? noVersion);
  const selected = token?.id !== undefined && store?.isSelected(token.id) === true;
  return createElement(
    "span",
    {
      "data-part": "input-token",
      "data-slot": "token-input-token",
      "data-token-type": token?.type,
      "data-token-id": token?.id,
      "data-selected": selected ? "" : undefined,
      "data-pending": token?.status === "pending" ? "" : undefined,
      "data-error": token?.status === "error" ? "" : undefined,
      "data-disabled": ctx?.disabled ? "" : undefined,
      "data-readonly": ctx?.readOnly ? "" : undefined,
      ...rest,
    },
    children ?? nodeText(token?.label),
  );
}

/**
 * Removes the token it sits in. For pointers only, so it is hidden from
 * assistive technology and out of the tab order: the keyboard's way is Backspace.
 */
export function TokenInputTokenRemove({
  onClick,
  onPointerDown,
  onMouseDown,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactNode {
  const ctx = useContext(TokenCompoundContext);
  const token = useContext(TokenItemContext);
  return createElement(
    "button",
    {
      type: "button",
      tabIndex: -1,
      "aria-hidden": "true",
      "data-part": "input-token-remove",
      "data-slot": "token-input-token-remove",
      disabled: ctx !== null && (ctx.disabled || ctx.readOnly) ? true : undefined,
      "data-disabled": ctx?.disabled ? "" : undefined,
      "data-readonly": ctx?.readOnly ? "" : undefined,
      ...rest,
      // A press keeps focus and the caret in the editor.
      onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
        onPointerDown?.(event);
        event.preventDefault();
      },
      onMouseDown: (event: React.MouseEvent<HTMLButtonElement>) => {
        onMouseDown?.(event);
        event.preventDefault();
      },
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (event.defaultPrevented || ctx === null || token?.id === undefined) return;
        ctx.store.removeToken(token.id);
        if (!ctx.store.focused()) ctx.store.focus();
      },
    },
    children ?? "×",
  );
}

// The compatibility names for this entry.
export * from "./compat/token-input";
