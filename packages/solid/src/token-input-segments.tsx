// The composed TokenInput on Solid: mixed text and token segments. `TokenInput`
// given children switches to this form; core's segment store owns the value,
// the undo stack and the editor keys, and this file renders the segments and
// routes the editor and the remove buttons into the store.
//
// The parts read the store from context, so they can sit anywhere under the
// root; each token's parts read the token from a context around it.
//
// @stable — follows semver.

import { createContext, createSignal, For, onCleanup, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { createTokenSegments, segmentsFromText, segmentsLabel, segmentsToText } from "@bevelo/core";
import type {
  SegmentToken,
  TokenSegment,
  TokenSegmentCodec,
  TokenSegments,
  TokenSegmentsChangeDetails,
  TokenSegmentsInsertOptions,
  TokenSegmentsStore,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** One token inside a segment value. */
export type Token = SegmentToken;
/** Plain text or a token. */
export type TokenInputSegment = TokenSegment;
/** Mixed text and token segments, in reading order. */
export type TokenInputValue = TokenSegments;
/** A serializer/parser pair converting tokens to and from plain text. */
export type TokenCodec<Value = Token> = TokenSegmentCodec<Value>;
/** What `onChange` reports next to the segments. */
export type TokenInputChangeDetails = TokenSegmentsChangeDetails;

/** Parses text into segments with a codec, or one token per separated piece. */
export function fromText(text: string, separatorOrCodec: string | TokenCodec = ","): TokenInputValue {
  return segmentsFromText(text, separatorOrCodec);
}

/** Writes segments as text: a codec formats each token, otherwise each token is its label. */
export function toText(value: TokenInputValue | readonly { readonly label: string }[], separatorOrCodec: string | TokenCodec = ""): string {
  return segmentsToText(value, separatorOrCodec);
}

/** The text a reader sees: text as it is, tokens as their labels. */
export function toLabel(value: TokenInputValue | readonly { readonly label: string }[] | string): string {
  return segmentsLabel(value);
}

/** The imperative surface of the composed form. */
export interface TokenInputSegmentsApi {
  getValue(): TokenInputValue;
  getLabel(): string;
  insert(segment: Token | string, options?: TokenSegmentsInsertOptions): void;
  updateToken(id: string, patch: Partial<Token>): void;
  removeToken(id: string): void;
  undo(): void;
  clear(): void;
  focus(): void;
}

/** A controller for a composed `TokenInput`: its api, once the field is mounted. */
export function createTokenInputSegmentsController(): Controller<TokenInputSegmentsApi> {
  return createController<TokenInputSegmentsApi>();
}

/** The props of the composed form: mixed text and token segments from parts. */
export type TokenInputSegmentsProps = {
  tokens?: undefined;
  /** Controlled segments. Left out, the field keeps its own. */
  value?: TokenInputValue | undefined;
  /** The segments an uncontrolled field starts with. */
  defaultValue?: TokenInputValue | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Accessible name of the group. */
  label?: string | undefined;
  /** Reports the next segments and why they changed. */
  onChange?: ((value: TokenInputValue, details: TokenInputChangeDetails) => void) | undefined;
  /** Enter in the editor: the segments and the editor's text. */
  onSubmit?: ((value: TokenInputValue) => void) | undefined;
  /** One token's markup, usually a `TokenInputToken` with a `TokenInputTokenRemove`. */
  renderToken?: ((token: Token, index: number) => JSX.Element) | undefined;
  controller?: Controller<TokenInputSegmentsApi> | undefined;
  children: JSX.Element;
  class?: string;
  style?: JSX.CSSProperties | string;
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

interface Scope {
  readonly store: TokenSegmentsStore;
  readonly version: () => number;
  readonly disabled: () => boolean;
  readonly readOnly: () => boolean;
  readonly setEditor: (editor: HTMLInputElement | undefined) => void;
  readonly focusEditor: () => void;
  readonly submit: () => void;
}

const ScopeContext = createContext<Scope>();
const TokenContext = createContext<() => Token>();

const KEYS = ["value", "defaultValue", "disabled", "readOnly", "label", "onChange", "onSubmit", "renderToken", "controller", "children", "tokens", "ref"] as const;

/** The composed root: the store, its context, and the text and tokens ahead of the children. */
export function TokenInputSegments(props: TokenInputSegmentsProps): JSX.Element {
  const [local, element] = splitProps(props, KEYS);
  const [version, setVersion] = createSignal(0);
  let editor: HTMLInputElement | undefined;
  const store = createTokenSegments({
    defaultValue: local.defaultValue,
    editor: () => editor,
    read: () => ({ value: local.value, disabled: local.disabled, readOnly: local.readOnly, onChange: local.onChange }),
  });
  onCleanup(store.subscribe(() => setVersion((count) => count + 1)));
  useControllerAttach(local.controller, {
    getValue: store.value,
    getLabel: store.label,
    insert: store.insert,
    updateToken: store.updateToken,
    removeToken: store.removeToken,
    undo: store.undo,
    clear: store.clear,
    focus: () => editor?.focus(),
  });
  const scope: Scope = {
    store,
    version,
    disabled: () => local.disabled === true,
    readOnly: () => local.readOnly === true,
    setEditor: (next) => (editor = next),
    focusEditor: () => editor?.focus(),
    submit: () => local.onSubmit?.(store.submitValue()),
  };
  const segments = (): TokenInputValue => {
    version();
    void local.value;
    return store.value();
  };
  return (
    <ScopeContext.Provider value={scope}>
      <div
        {...element}
        ref={(node: HTMLDivElement) => {
          const ref = local.ref;
          if (typeof ref === "function") (ref as (node: HTMLElement) => void)(node);
          else if (ref !== null && typeof ref === "object") (ref as { current?: unknown }).current = node;
        }}
        role="group"
        data-slot="token-input"
        aria-label={local.label || undefined}
        aria-disabled={local.disabled ? "true" : undefined}
        aria-readonly={local.readOnly ? "true" : undefined}
        data-disabled={local.disabled ? "" : undefined}
        data-readonly={local.readOnly ? "" : undefined}
      >
        <For each={segments()}>
          {(segment, index) =>
            typeof segment === "string" ? (
              <span data-part="input-text">{segment}</span>
            ) : (
              <TokenContext.Provider value={() => segment}>
                {local.renderToken !== undefined ? (
                  local.renderToken(segment, index())
                ) : (
                  <TokenInputToken>
                    {segment.label}
                    <TokenInputTokenRemove />
                  </TokenInputToken>
                )}
              </TokenContext.Provider>
            )
          }
        </For>
        {local.children}
      </div>
    </ScopeContext.Provider>
  );
}

/** The text field after the segments: Enter submits, Backspace at its start removes the token before it. */
export function TokenInputEditor(props: JSX.InputHTMLAttributes<HTMLInputElement>): JSX.Element {
  const scope = useContext(ScopeContext);
  const [local, rest] = splitProps(props, ["onKeyDown"]);
  onCleanup(() => scope?.setEditor(undefined));
  return (
    <input
      data-part="input-editor"
      {...rest}
      ref={(node) => scope?.setEditor(node)}
      disabled={scope?.disabled() || undefined}
      readOnly={scope?.readOnly() || undefined}
      onKeyDown={(event) => {
        const handler = local.onKeyDown;
        if (typeof handler === "function") handler(event);
        if (event.defaultPrevented || scope === undefined) return;
        const action = scope.store.key(event);
        if (action === undefined) return;
        event.preventDefault();
        if (action.type === "submit") scope.submit();
      }}
    />
  );
}

/** One token's element, carrying its type, id and status. */
export function TokenInputToken(props: JSX.HTMLAttributes<HTMLSpanElement>): JSX.Element {
  const token = useContext(TokenContext);
  const [local, rest] = splitProps(props, ["children"]);
  return (
    <span
      data-part="input-token"
      data-token-type={token?.().type}
      data-token-id={token?.().id}
      data-pending={token?.().status === "pending" ? "" : undefined}
      data-error={token?.().status === "error" ? "" : undefined}
      {...rest}
    >
      {local.children ?? token?.().label}
    </span>
  );
}

/** Removes the token it sits in and returns focus to the editor. */
export function TokenInputTokenRemove(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const scope = useContext(ScopeContext);
  const token = useContext(TokenContext);
  const [local, rest] = splitProps(props, ["children", "onClick"]);
  return (
    <button
      type="button"
      data-part="input-token-remove"
      aria-label={token ? `Remove ${token().label}` : undefined}
      disabled={scope?.disabled() || scope?.readOnly() || undefined}
      {...rest}
      onClick={(event) => {
        const handler = local.onClick;
        if (typeof handler === "function") handler(event);
        const id = token?.().id;
        if (event.defaultPrevented || scope === undefined || id === undefined) return;
        scope.store.removeToken(id);
        scope.focusEditor();
      }}
    >
      {local.children ?? "×"}
    </button>
  );
}
