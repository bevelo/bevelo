// The Solid adapter for the token-input primitive.
//
// The host owns the token list: `tokens` is what renders, and `onChange` says what
// the host should put there next. The primitive owns the text, the suggestion
// listbox (open, highlight, the arrows), the commit and remove rules and the chip
// tab stop. Solid owns every element, and the three things a DOM-free kernel
// cannot do are here:
//
// - after the primitive moves the chip tab stop, this wrapper focuses that chip;
// - after a chip is removed, focus goes to the input, the one element that always
//   still exists;
// - a controlled field the host did not accept shows the host's text again, because
//   the refused text never became the bound value.
//
// @stable — follows semver.

import { For, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { tokenInputPrimitive } from "@bevelo/core/primitives/token-input";
import type {
  PrimitiveToken,
  PrimitiveTokenInputApi,
  PrimitiveTokenInputOptions,
  PrimitiveTokenInputState,
} from "@bevelo/core/primitives/token-input";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, PartOptions } from "./headless";
import { TokenInputSegments } from "./token-input-segments";
import type { TokenInputSegmentsProps } from "./token-input-segments";

/** The props a token field takes: a token list, or with children mixed text and token segments. */
export type TokenInputProps = TokenInputListProps | TokenInputSegmentsProps;

/** The props of the token-list form. */
export type TokenInputListProps = {
  /** The committed tokens; the host owns this list. */
  tokens?: readonly PrimitiveToken[];
  value?: undefined;
  defaultValue?: undefined;
  children?: undefined;
  /** Controlled input text. Left out, the field keeps its own copy. */
  inputValue?: string | undefined;
  /** Disables typing, adding and removing. */
  disabled?: boolean;
  /** Accessible name of the field. */
  label?: string;
  placeholder?: string;
  /** Suggestions the listbox offers for the typed text. */
  suggestions?: readonly string[];
  /** Reports the next token list; the host owns what follows. */
  onChange?: ((tokens: readonly PrimitiveToken[]) => void) | undefined;
  /** Reports the input text on every edit. */
  onInput?: ((value: string) => void) | undefined;
  /** Reports the same text as `onInput`, for hosts that only want the query. */
  onQueryChange?: ((query: string) => void) | undefined;
  /** Replace the field's element. It receives the part's props and state. */
  render?: HeadlessPartRender<PrimitiveTokenInputState>;
  /** A chip's content in place of the token's label. */
  renderToken?: (token: PrimitiveToken, index: number) => JSX.Element;
  /** Shows the tokens but refuses every add and remove, staying focusable. */
  readOnly?: boolean;
  /** Enter in an empty editor: the tokens, as `{ id, type, value, label }` values. */
  onSubmit?: (value: TokenValue[]) => void;
  /** Receives the field's api (`add`, `remove`, `getValue`, `focus`, ...) while mounted. */
  controller?: Controller<TokenInputApi>;
  /** The field's element. */
  ref?: unknown;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type TokenHandle = HeadlessHandle<
  PrimitiveTokenInputOptions,
  PrimitiveTokenInputState,
  PrimitiveTokenInputApi
>;

const OPTION_KEYS = [
  "renderToken",
  "readOnly",
  "onSubmit",
  "controller",
  "tokens",
  "inputValue",
  "disabled",
  "label",
  "placeholder",
  "suggestions",
  "onChange",
  "onInput",
  "onQueryChange",
  "render",
] as const;

const NO_TOKENS: readonly PrimitiveToken[] = [];
const NO_SUGGESTIONS: readonly string[] = [];
const NO_OPTIONS: readonly string[] = [];

/** Sets a ref from either form a host may pass: a callback or a `{ current }` box. */
function assignRef(ref: unknown, node: HTMLElement | null): void {
  if (typeof ref === "function") {
    (ref as (value: HTMLElement | null) => void)(node);
    return;
  }
  if (ref !== null && typeof ref === "object") {
    (ref as { current?: unknown }).current = node;
  }
}

/**
 * The suggestions the listbox shows right now. Read through the root state, so the
 * read is tracked: a keystroke that changes the list re-runs the reader.
 */
function visibleOf(handle: TokenHandle): readonly string[] {
  const options = handle.state()["options"];
  return Array.isArray(options) ? (options as readonly string[]) : NO_OPTIONS;
}

/** A token as `getValue` and `onSubmit` report it. */
export interface TokenValue {
  readonly id: string;
  readonly type: string;
  readonly value: string;
  readonly label: string;
}

/** The imperative surface a controller carries. */
export type TokenInputApi = PrimitiveTokenInputApi & {
  getValue(): TokenValue[];
  /** The token labels, comma separated. */
  getLabel(): string;
  removeToken(id: string): void;
  /** Focuses the text editor. */
  focus(): void;
};

/** A controller for a `TokenInput`: its api, once the field is mounted. */
export function createTokenInputController(): Controller<TokenInputApi> {
  return createController<TokenInputApi>();
}

const tokenValues = (tokens: readonly PrimitiveToken[]): TokenValue[] =>
  tokens.map((token) => ({ id: token.id, type: "token", value: token.id, label: token.label }));

/** One committed token: its label and a remove button. */
function TokenChip(props: {
  readonly handle: TokenHandle;
  readonly index: number;
  readonly token: PrimitiveToken;
  readonly renderToken: ((token: PrimitiveToken, index: number) => JSX.Element) | undefined;
  readonly readOnly: boolean;
}): JSX.Element {
  // A getter, so the address follows the chip when a removal shifts it.
  const address: PartOptions = {
    get index() {
      return props.index;
    },
  };
  // The label span is built once; it reads the token's label reactively in its own JSX.
  const text = (
    <span data-token-label="">
      {props.renderToken === undefined ? props.token.label : props.renderToken(props.token, props.index)}
    </span>
  );
  // Built once per chip, outside the accessor, for the same reason as the rows.
  const remove = usePart(
    props.handle,
    "input-token-remove",
    () => (props.readOnly ? { children: "\u00d7", disabled: true } : { children: "\u00d7" }),
    undefined,
    address,
  );
  return usePart(
    props.handle,
    "input-token",
    () => ({ children: [text, remove] }),
    undefined,
    address,
  );
}

/** One suggestion row of the listbox. */
function OptionRow(props: { readonly handle: TokenHandle; readonly index: number }): JSX.Element {
  const address: PartOptions = {
    get index() {
      return props.index;
    },
  };
  return usePart(
    props.handle,
    "option",
    () => ({ children: visibleOf(props.handle)[props.index] }),
    undefined,
    address,
  );
}

/**
 * A token field: committed chips, one text input, and an optional suggestion list.
 * Its two call signatures are a typed const, not function overloads: Solid's hot-reload
 * transform rewrites each overload declaration into a binding of its own and fails to parse.
 */
export const TokenInput: {
  (props: TokenInputListProps): JSX.Element;
  (props: TokenInputSegmentsProps): JSX.Element;
} = (props: TokenInputProps): JSX.Element => {
  if ("children" in props) return TokenInputSegments(props as TokenInputSegmentsProps);
  return TokenInputList(props);
};

function TokenInputList(props: TokenInputListProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: each prop read here is tracked by the update effect.
  const options = (): Partial<PrimitiveTokenInputOptions> => ({
    tokens: local.tokens ?? NO_TOKENS,
    disabled: local.disabled === true,
    label: local.label ?? "",
    placeholder: local.placeholder ?? "",
    suggestions: local.suggestions ?? NO_SUGGESTIONS,
    ...(local.inputValue === undefined ? {} : { inputValue: local.inputValue }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.readOnly === true ? { onChange: () => {} } : {}),
    ...(local.onInput === undefined ? {} : { onInput: local.onInput }),
    ...(local.onQueryChange === undefined ? {} : { onQueryChange: local.onQueryChange }),
  });

  const handle = usePrimitive(tokenInputPrimitive, options);

  // Built once: `For` follows the token list, so a rebuild never drops a focused chip.
  const chipRows = (
    <For each={local.tokens ?? NO_TOKENS}>
      {(token, index) => (
        <TokenChip
          handle={handle}
          index={index()}
          token={token}
          renderToken={local.renderToken}
          readOnly={local.readOnly === true}
        />
      )}
    </For>
  );

  const chips = usePart(handle, "chips", () => ({ children: chipRows }));

  const kernel = handle.api as PrimitiveTokenInputApi;
  let editorElement: HTMLInputElement | undefined;
  useControllerAttach(local.controller, {
    ...kernel,
    getValue: () => tokenValues(kernel.tokens()),
    getLabel: () => kernel.tokens().map((token) => token.label).join(", "),
    removeToken: (id: string) => kernel.remove(id),
    focus: () => editorElement?.focus(),
  });
  const editor = usePart(handle, "input-editor", () => ({
    ...(local.readOnly === true ? { readOnly: true } : {}),
    ref: (node: HTMLInputElement) => {
      editorElement = node;
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.isComposing || (editorElement?.value ?? "") !== "") return;
      local.onSubmit?.(tokenValues(kernel.tokens()));
    },
  }));

  // Built once; `For` follows the suggestion list the state reports.
  const optionRows = (
    <For each={visibleOf(handle)}>
      {(_text, index) => <OptionRow handle={handle} index={index()} />}
    </For>
  );
  const listbox = usePart(handle, "listbox", () => ({ children: optionRows }));

  return usePart<PrimitiveTokenInputState>(
    handle,
    "root",
    () => {
      const hostRef = element["ref"];
      return {
        ...element,
        ...(hostRef === undefined ? {} : { ref: (node: HTMLElement | null) => assignRef(hostRef, node) }),
        children: [chips, editor, listbox],
      };
    },
    local.render,
  );
}

export {
  createTokenInputSegmentsController,
  fromText,
  toLabel,
  toText,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
} from "./token-input-segments";
export type {
  Token,
  TokenCodec,
  TokenInputChangeDetails,
  TokenInputSegment,
  TokenInputSegmentsApi,
  TokenInputSegmentsProps,
  TokenInputValue,
} from "./token-input-segments";
