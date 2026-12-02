/**
 * @stable
 */
import { createContext, createElement, Fragment, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, KeyboardEvent, ReactElement, ReactNode, Ref } from "react";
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
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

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

/** Structured token segment stored inside `TokenInputValue`. */
export interface Token {
  readonly id?: string | undefined;
  readonly type: string;
  readonly value: string;
  readonly label: string;
  readonly data?: Record<string, unknown> | undefined;
  readonly status?: string | undefined;
}

/** Mixed plain text and token segments for compound `TokenInput`. */
export type TokenInputSegment = string | Token;
export type TokenInputValue = readonly TokenInputSegment[];

/** Custom serializer/parser pair for converting tokens to and from plain text. */
export interface TokenCodec<Value = Token> {
  parse(text: string): (string | Value)[];
  format(token: Value): string;
}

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
export type TokenInputChangeDetails = {
  readonly reason: string;
  readonly removed: readonly Token[];
};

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

let nextTokenUid = 0;
function withTokenId(segment: TokenInputSegment): TokenInputSegment {
  if (typeof segment === "string" || segment.id) return segment;
  nextTokenUid += 1;
  return { ...segment, id: `tok-${nextTokenUid}` };
}

/** Parses plain text into `TokenInputValue` segments using a `TokenCodec` or delimiter. */
export function fromText(
  text: string,
  separatorOrCodec: string | TokenCodec<Token> = ",",
): TokenInputValue {
  if (typeof separatorOrCodec === "object") {
    return separatorOrCodec.parse(text).map(withTokenId);
  }
  return text
    .split(separatorOrCodec)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((label, idx) => ({ id: `${label}-${idx}`, type: "token", value: label, label }));
}

/** Formats `TokenInputValue` (or `PrimitiveToken[]`) back into plain text. */
export function toText(
  tokens: TokenInputValue | readonly PrimitiveToken[],
  separatorOrCodec: string | TokenCodec<Token> = "",
): string {
  if (typeof separatorOrCodec === "object") {
    return tokens
      .map((seg) => (typeof seg === "string" ? seg : separatorOrCodec.format(seg as Token)))
      .join("");
  }
  const sep = separatorOrCodec;
  return tokens
    .map((seg) => (typeof seg === "string" ? seg : seg.label))
    .join(sep);
}

/** Human-readable text from either tokens or mixed string/token segments. */
export function toLabel(
  value: TokenInputValue | readonly PrimitiveToken[] | string,
): string {
  if (typeof value === "string") return value;
  return value.map((seg) => (typeof seg === "string" ? seg : seg.label)).join("");
}

/** Creates an imperative controller for a `TokenInput`. */
export function createTokenInputController(): Controller<TokenInputApi> {
  return createController<TokenInputApi>();
}

const TokenCompoundContext = createContext<{
  readonly handle: TokenHandle | null;
  readonly tokens: readonly PrimitiveToken[];
  readonly segments: TokenInputValue;
  readonly readOnly: boolean;
  readonly disabled: boolean;
  readonly removeById: (id: string) => void;
  readonly editorRef: { current: HTMLInputElement | null };
  readonly onInputKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
} | null>(null);
const TokenItemRemoveContext = createContext<{ readonly tokenId: string } | null>(null);

function TokenInputCompound(props: TokenInputSegmentsProps): ReactElement {
  const {
    value: valueProp,
    defaultValue = [],
    inputValue: _iv,
    disabled = false,
    readOnly = false,
    label = "",
    placeholder: _pl,
    suggestions: _sg,
    tokens: _tk,
    onChange,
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
    ...element
  } = props;

  const [internalSegments, setInternalSegments] = useState<TokenInputValue>(() =>
    defaultValue.map(withTokenId),
  );
  const [undoStack, setUndoStack] = useState<TokenInputValue[]>([]);
  const segments = useMemo(
    () => (valueProp !== undefined ? valueProp.map(withTokenId) : internalSegments),
    [valueProp, internalSegments],
  );
  const editorRef = useRef<HTMLInputElement | null>(null);

  const commitSegments = useCallback(
    (next: TokenInputValue, reason: string) => {
      if (disabled || readOnly) return;
      const prevTokens = segments.filter((s): s is Token => typeof s !== "string");
      const nextIds = new Set(
        next.filter((s): s is Token => typeof s !== "string").map((t) => t.id),
      );
      const removed = prevTokens.filter((t) => !nextIds.has(t.id));
      if (valueProp === undefined) {
        setUndoStack((hist) => [...hist.slice(-49), internalSegments]);
        setInternalSegments(next);
      }
      onChange?.(next, { reason, removed });
    },
    [disabled, readOnly, segments, valueProp, internalSegments, onChange],
  );

  const removeById = useCallback(
    (id: string) => {
      commitSegments(
        segments.filter((seg) => typeof seg === "string" || seg.id !== id),
        "remove",
      );
    },
    [commitSegments, segments],
  );

  const insertSegment = useCallback(
    (
      segment: Token | string,
      options?: { readonly at?: "start" | "end" | "caret" | number; readonly resolve?: Promise<unknown> },
    ) => {
      const tagged = withTokenId(segment);
      const next = options?.at === "start" ? [tagged, ...segments] : [...segments, tagged];
      commitSegments(next, "insert");
    },
    [segments, commitSegments],
  );

  const updateToken = useCallback(
    (id: string, patch: Partial<Token>) => {
      const next = segments.map((seg) =>
        typeof seg !== "string" && seg.id === id ? { ...seg, ...patch } : seg,
      );
      commitSegments(next, "update");
    },
    [segments, commitSegments],
  );

  const undo = useCallback(() => {
    if (valueProp === undefined && undoStack.length > 0) {
      const prev = undoStack[undoStack.length - 1] ?? [];
      setUndoStack((hist) => hist.slice(0, -1));
      setInternalSegments(prev);
      onChange?.(prev, { reason: "undo", removed: [] });
    }
  }, [valueProp, undoStack, onChange]);

  const clear = useCallback(() => {
    commitSegments([], "clear");
  }, [commitSegments]);

  const controllerApi = useMemo<TokenInputApi>(
    () => ({
      tokens: () =>
        segments
          .filter((s): s is Token => typeof s !== "string")
          .map((t) => ({ id: t.id ?? t.value, label: t.label })),
      inputValue: () => editorRef.current?.value ?? "",
      visibleOptions: () => [],
      activeIndex: () => -1,
      isOpen: () => false,
      open: () => {},
      close: () => {},
      next: () => {},
      prev: () => {},
      add: (label: string) => insertSegment({ type: "token", value: label, label }),
      remove: removeById,
      setInput: () => {},
      setFocus: () => {},
      stepFocus: () => {},
      edgeFocus: () => {},
      focusId: () => "",
      listboxId: () => "",
      getValue: () => segments,
      getLabel: () => toLabel(segments) + (editorRef.current?.value ?? ""),
      insert: insertSegment,
      updateToken,
      removeToken: removeById,
      undo,
      clear,
      focus: () => editorRef.current?.focus(),
    }),
    [segments, insertSegment, updateToken, removeById, undo, clear],
  );
  useControllerAttach(controller, controllerApi);

  const onInputKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter" && !e.shiftKey && onSubmit) {
        e.preventDefault();
        onSubmit(segments);
      }
    },
    [onSubmit, segments],
  );

  const renderedTokens = renderToken
    ? segments
        .filter((s): s is Token => typeof s !== "string")
        .map((tok, i) =>
          createElement(
            TokenItemRemoveContext.Provider,
            { key: tok.id ?? String(i), value: { tokenId: tok.id ?? tok.value } },
            renderToken(tok),
          ),
        )
    : null;

  return createElement(
    TokenCompoundContext.Provider,
    {
      value: {
        handle: null,
        tokens: [],
        segments,
        readOnly,
        disabled,
        removeById,
        editorRef,
        onInputKeyDown,
      },
    },
    createElement(
      "div",
      {
        "data-slot": "token-input",
        "aria-label": label || undefined,
        "aria-disabled": disabled ? "true" : undefined,
        "aria-readonly": readOnly ? "true" : undefined,
        className,
        style,
        ref: ref as Ref<HTMLDivElement>,
        ...element,
      },
      renderedTokens,
      children,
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
        const tagged = withTokenId(
          typeof segment === "string" ? { type: "token", value: segment, label: segment } : segment,
        ) as Token;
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
  if (ctx === null || ctx.handle === null) {
    const { onKeyDown, ...rest } = props;
    return createElement("input", {
      "data-part": "input-editor",
      disabled: ctx?.disabled,
      readOnly: ctx?.readOnly,
      ...rest,
      ref: ctx ? ctx.editorRef : undefined,
      onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
        ctx?.onInputKeyDown(e);
        onKeyDown?.(e);
      },
    });
  }
  return usePart(ctx.handle as never, "input-editor", props);
}

export function TokenInputToken({
  index = 0,
  children,
  ...rest
}: ComponentPropsWithoutRef<"span"> & { readonly index?: number | undefined }): ReactNode {
  const ctx = useContext(TokenCompoundContext);
  if (ctx === null || ctx.handle === null) {
    return createElement("span", { "data-part": "input-token", ...rest }, children ?? nodeText(children));
  }
  return usePart(ctx.handle as never, "input-token", { ...rest, children }, undefined, { index });
}

export function TokenInputTokenRemove({
  index = 0,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & { readonly index?: number | undefined }): ReactNode {
  const ctx = useContext(TokenCompoundContext);
  const tokenCtx = useContext(TokenItemRemoveContext);
  if (ctx === null || ctx.handle === null) {
    return createElement(
      "button",
      {
        type: "button",
        "data-part": "input-token-remove",
        ...rest,
        onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
          if (tokenCtx && ctx) ctx.removeById(tokenCtx.tokenId);
          onClick?.(e);
        },
      },
      children ?? "\u00d7",
    );
  }
  return usePart(ctx.handle as never, "input-token-remove", { ...rest, children: children ?? "\u00d7" }, undefined, { index });
}

