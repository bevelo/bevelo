/**
 * @stable
 */
import {
  createContext,
  createElement,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  ClipboardEvent,
  ComponentPropsWithoutRef,
  CSSProperties,
  KeyboardEvent,
  ReactElement,
  ReactNode,
  Ref,
} from "react";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { nodeText } from "./compound-helpers";
import { tokenInputPrimitive } from "@bevelo/core/primitives/token-input";
import type {
  PrimitiveToken,
  PrimitiveTokenInputApi,
  PrimitiveTokenInputOptions,
  PrimitiveTokenInputState,
} from "@bevelo/core/primitives/token-input";
import { announce } from "@bevelo/dom";
import { createTokenSegments, segmentsFromText, segmentsLabel, segmentsToText, segmentTokens } from "@bevelo/core";
import type {
  SegmentToken,
  TokenSegment,
  TokenSegmentCodec,
  TokenSegments,
  TokenSegmentsChangeDetails,
  TokenSegmentsStore,
} from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import { TriggerFieldContext, TriggerTokenContext } from "./trigger-field-context";
import type { TriggerTokenSink } from "./trigger-field-context";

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
// With composed children the field holds mixed text and token segments instead.
// Core's segment store owns that value, its undo stack and the editor keys
// (Enter submits, Backspace at the editor's start removes the token before it,
// Command/Control+Z in an empty editor undoes); this wrapper renders the
// segments and routes the editor's keys and the remove buttons into it.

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
  clear(): void;
  focus(): void;
};

/** What `TokenInput`'s compound mode reports with each segment change. */
export type TokenInputChangeDetails = TokenSegmentsChangeDetails;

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
  /** The key that submits: a plain Enter, or Mod+Enter, where a plain Enter does nothing. */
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
  /** Text format for tokens in the form value and `TokenInputEditor`'s form. Without it, tokens post their labels. */
  codec?: TokenCodec | undefined;
  /** The form field the value posts under, as codec text. */
  name?: string | undefined;
  /** The id of the form the value and the editor belong to. */
  form?: string | undefined;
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
    handle as never,
    "input-token-remove",
    { children: "\u00d7" },
    undefined,
    { index },
  );
  return usePart(
    handle as never,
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
  return usePart(handle as never, "option", { children: option }, undefined, { index });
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

type SegmentsContextValue = {
  readonly store: TokenSegmentsStore;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly form: string | undefined;
  readonly editorRef: { current: HTMLInputElement | null };
  readonly setEditor: (node: HTMLInputElement | null) => void;
  readonly onEditorKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  readonly onEditorPaste: (event: ClipboardEvent<HTMLInputElement>) => void;
  readonly syncForm: () => void;
};
const TokenCompoundContext = createContext<SegmentsContextValue | null>(null);
const TokenItemContext = createContext<Token | null>(null);

/** Announces a removed token by its kind and label, from the segments it was removed from. */
function announceRemoved(segments: TokenSegments, id: string): void {
  const token = segments.find(
    (segment): segment is Token => typeof segment !== "string" && segment.id === id,
  );
  if (token !== undefined) announce(`Removed ${token.type ?? "token"} ${token.label}`);
}

/** The default content of one token: its label and a remove button. */
function DefaultToken(): ReactNode {
  const token = useContext(TokenItemContext);
  return createElement(TokenInputToken, null, token?.label, createElement(TokenInputTokenRemove));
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
    onSubmit,
    renderToken,
    children,
    className,
    style,
    render: _rd,
    ref,
    codec,
    name,
    form,
    submitShortcut: _submitShortcut,
    ...element
  } = props;

  const latest = useRef(props);
  latest.current = props;
  const editorRef = useRef<HTMLInputElement | null>(null);
  const [editorNode, setEditorNode] = useState<HTMLInputElement | null>(null);
  const setEditor = useCallback((node: HTMLInputElement | null) => {
    editorRef.current = node;
    setEditorNode(node);
  }, []);
  const formRef = useRef<HTMLInputElement | null>(null);
  const [store] = useState(() =>
    createTokenSegments({ defaultValue, read: () => latest.current, editor: () => editorRef.current }),
  );
  useSyncExternalStore(store.subscribe, store.version, store.version);
  const segments = store.value();

  // The form value is the submit value as codec text. The editor's text is not
  // in the store until a change or a key, so the editor syncs it too.
  const syncForm = useCallback(() => {
    const field = formRef.current;
    if (field !== null) field.value = segmentsToText(store.submitValue(), latest.current.codec ?? "");
  }, [store]);
  useEffect(() => syncForm());

  const controllerApi = useMemo<TokenInputApi>(
    () => ({
      tokens: () =>
        segmentTokens(store.value()).map((token) => ({ id: token.id ?? token.value, label: token.label })),
      inputValue: () => editorRef.current?.value ?? "",
      visibleOptions: () => [],
      activeIndex: () => -1,
      isOpen: () => false,
      open: () => {},
      close: () => {},
      next: () => {},
      prev: () => {},
      add: (text: string) => store.insert({ type: "token", value: text, label: text }),
      remove: store.removeToken,
      setInput: () => {},
      setFocus: () => {},
      stepFocus: () => {},
      edgeFocus: () => {},
      focusId: () => "",
      listboxId: () => "",
      getValue: store.value,
      getLabel: store.label,
      insert: store.insert,
      updateToken: store.updateToken,
      removeToken: store.removeToken,
      undo: store.undo,
      clear: store.clear,
      focus: () => editorRef.current?.focus(),
    }),
    [store],
  );
  useControllerAttach(controller, controllerApi);

  const context = useMemo<SegmentsContextValue>(
    () => ({
      store,
      disabled,
      readOnly,
      form,
      editorRef,
      setEditor,
      syncForm,
      onEditorKeyDown: (event) => {
        // An input has no newline, so under Mod+Enter a plain Enter leaves the text as it is.
        if (
          latest.current.submitShortcut === "mod+enter" &&
          event.key === "Enter" &&
          !(event.metaKey || event.ctrlKey)
        ) {
          event.preventDefault();
          return;
        }
        const before = store.value();
        const action = store.key(event.nativeEvent);
        if (action === undefined) return;
        if (action.type === "remove") announceRemoved(before, action.id);
        if (action.type !== "submit") {
          event.preventDefault();
          return;
        }
        const submit = latest.current.onSubmit;
        if (submit === undefined) return;
        event.preventDefault();
        submit(store.submitValue());
      },
      onEditorPaste: (event) => {
        // Text that holds codec tokens pastes as tokens; plain text is left to the input.
        const codec = latest.current.codec;
        if (codec === undefined) return;
        const text = event.clipboardData.getData("text/plain");
        if (text === "") return;
        const parsed = segmentsFromText(text, codec);
        if (!parsed.some((segment) => typeof segment !== "string")) return;
        event.preventDefault();
        for (const segment of parsed) {
          if (typeof segment === "string") store.insert(segment);
          else store.insert({ type: segment.type, value: segment.value, label: segment.label });
        }
      },
    }),
    [store, disabled, readOnly, form, setEditor, syncForm],
  );

  // A trigger menu's choice becomes a token at the caret, then a space. A pending
  // choice is inserted with its own id, so its load can rename it or remove it.
  const chosenSeq = useRef(0);
  const insertChosen = useCallback<TriggerTokenSink>(
    (token, options) => {
      if (!store.editable()) return;
      chosenSeq.current += 1;
      const id = `chosen-${chosenSeq.current}`;
      const settled = options.resolve?.then(
        (result) => {
          const label =
            typeof result === "object" && result !== null && "label" in result
              ? String((result as { label: unknown }).label)
              : undefined;
          store.updateToken(id, label === undefined ? { status: undefined } : { label, status: undefined });
        },
        () => store.removeToken(id),
      );
      store.insert(
        { id, type: token.type ?? "token", value: token.value, label: token.label },
        settled === undefined ? undefined : { resolve: settled },
      );
      store.insert(" ");
    },
    [store],
  );

  const rendered = segments.map((segment, index) =>
    typeof segment === "string"
      ? createElement("span", { key: `text-${index}`, "data-part": "input-text" }, segment)
      : createElement(
          TokenItemContext.Provider,
          { key: segment.id ?? String(index), value: segment },
          renderToken ? renderToken(segment) : createElement(DefaultToken),
        ),
  );

  return createElement(
    TokenCompoundContext.Provider,
    { value: context },
    createElement(
      TriggerTokenContext.Provider,
      { value: insertChosen },
      createElement(
      TriggerFieldContext.Provider,
      { value: editorNode },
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
        rendered,
        children,
        name === undefined
        ? null
        : createElement("input", {
            ref: formRef,
            type: "hidden",
            name,
            form,
            disabled: disabled || undefined,
            defaultValue: segmentsToText(segments, codec ?? ""),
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
  // is a report; the lists reported over stack up for `undo` to report back.
  const latest = useRef({ tokens, onChange, disabled });
  latest.current = { tokens, onChange, disabled };
  const history = useRef<(readonly PrimitiveToken[])[]>([]);
  const reportTokens = useCallback((next: readonly PrimitiveToken[]) => {
    history.current = [...history.current.slice(-49), latest.current.tokens];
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
        latest.current.onChange?.(previous);
      },
      clear: () => edit(() => []),
      focus: () => editorRef.current?.focus(),
    };
  }, [handle.api, reportTokens]);
  useControllerAttach(controller, controllerApi);

  const chips = usePart(handle as never, "chips", {
    children: tokens.map((token, index) =>
      createElement(TokenChip, {
        key: token.id,
        handle,
        index,
        label: token.label,
      }),
    ),
  });

  const editor = usePart(handle as never, "input-editor", { ref: editorRef });
  const visibleCount = handle.api.visibleOptions().length;
  const listbox = usePart(handle as never, "listbox", {
    children: Array.from({ length: visibleCount }, (_unused, index) =>
      createElement(TokenOption, { key: index, handle, index }),
    ),
  });

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, chips, editor, listbox),
    },
    render as never,
  ) as ReactElement;
}

TokenInput.displayName = "token-input";

export function TokenInputEditor(props: ComponentPropsWithoutRef<"input">): ReactNode {
  const ctx = useContext(TokenCompoundContext);
  const composing = useRef(false);
  const { onKeyDown, onInput, onPaste, onCompositionStart, onCompositionEnd, ...rest } = props;
  return createElement("input", {
    "data-part": "input-editor",
    form: ctx?.form,
    disabled: ctx?.disabled === true ? true : undefined,
    readOnly: ctx?.readOnly === true ? true : undefined,
    ...rest,
    ref: ctx ? ctx.setEditor : undefined,
    onInput: (event: React.InputEvent<HTMLInputElement>) => {
      onInput?.(event);
      ctx?.syncForm();
    },
    onCompositionStart: (event: React.CompositionEvent<HTMLInputElement>) => {
      composing.current = true;
      onCompositionStart?.(event);
    },
    onCompositionEnd: (event: React.CompositionEvent<HTMLInputElement>) => {
      composing.current = false;
      onCompositionEnd?.(event);
    },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      onKeyDown?.(event);
      if (event.defaultPrevented) return;
      // Keys during an input method's composition belong to the IME. Enter confirms the
      // composition, so it must not reach the form's implicit submit either.
      if (composing.current || event.nativeEvent.isComposing) {
        if (event.key === "Enter") event.preventDefault();
        return;
      }
      ctx?.onEditorKeyDown(event);
    },
    onPaste: (event: React.ClipboardEvent<HTMLInputElement>) => {
      onPaste?.(event);
      if (!event.defaultPrevented) ctx?.onEditorPaste(event);
    },
  });
}

/** One token's element; inside `renderToken` it carries the token's type, id and status. */
export function TokenInputToken({ children, ...rest }: ComponentPropsWithoutRef<"span">): ReactNode {
  const token = useContext(TokenItemContext);
  const ctx = useContext(TokenCompoundContext);
  return createElement(
    "span",
    {
      "data-part": "input-token",
      "data-slot": "token-input-token",
      "data-token-type": token?.type,
      "data-token-id": token?.id,
      "data-pending": token?.status === "pending" ? "" : undefined,
      "data-error": token?.status === "error" ? "" : undefined,
      "data-disabled": ctx?.disabled ? "" : undefined,
      "data-readonly": ctx?.readOnly ? "" : undefined,
      ...rest,
    },
    children ?? nodeText(token?.label),
  );
}

/** Removes the token it sits in. */
export function TokenInputTokenRemove({
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactNode {
  const ctx = useContext(TokenCompoundContext);
  const token = useContext(TokenItemContext);
  return createElement(
    "button",
    {
      type: "button",
      "data-part": "input-token-remove",
      "data-slot": "token-input-token-remove",
      "aria-label": token ? `Remove ${token.label}` : undefined,
      disabled: ctx !== null && (ctx.disabled || ctx.readOnly) ? true : undefined,
      "data-disabled": ctx?.disabled ? "" : undefined,
      "data-readonly": ctx?.readOnly ? "" : undefined,
      ...rest,
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (event.defaultPrevented || ctx === null || token?.id === undefined) return;
        const before = ctx.store.value();
        ctx.store.removeToken(token.id);
        announceRemoved(before, token.id);
        ctx.editorRef.current?.focus();
      },
    },
    children ?? "\u00d7",
  );
}
