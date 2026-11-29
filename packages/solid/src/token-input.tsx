// The Solid adapter for the token-input primitive.
//
// The host owns the token list: `tokens` is what renders, and `onChange` (the older
// `onTokensChange`) says what the host should put there next. The primitive owns the
// text, the suggestion listbox (open, highlight, the arrows), the commit and remove
// rules and the chip tab stop. Solid owns every element, and the three things a
// DOM-free kernel cannot do are here:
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
import { tokenInputPrimitive } from "@ui-kit/core/primitives/token-input";
import type {
  PrimitiveToken,
  PrimitiveTokenInputApi,
  PrimitiveTokenInputOptions,
  PrimitiveTokenInputState,
} from "@ui-kit/core/primitives/token-input";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, PartOptions } from "./headless";

/** The props a token field takes. */
export type TokenInputProps = {
  /** The committed tokens; the host owns this list. */
  tokens?: readonly PrimitiveToken[];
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
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onTokensChange?: ((tokens: readonly PrimitiveToken[]) => void) | undefined;
  /** Reports the input text on every edit. */
  onInput?: ((value: string) => void) | undefined;
  /** Older name for `onInput`; folded by the kernel, one call per gesture. */
  onInputValueChange?: ((value: string) => void) | undefined;
  /** Reports the same text as `onInput`, for hosts that only want the query. */
  onQueryChange?: ((query: string) => void) | undefined;
  /** Replace the field's element. It receives the part's props and state. */
  render?: HeadlessPartRender<PrimitiveTokenInputState>;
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
  "tokens",
  "inputValue",
  "disabled",
  "label",
  "placeholder",
  "suggestions",
  "onChange",
  "onTokensChange",
  "onInput",
  "onInputValueChange",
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

/** One committed token: its label and a remove button. */
function TokenChip(props: {
  readonly handle: TokenHandle;
  readonly index: number;
  readonly token: PrimitiveToken;
  readonly onRemoved: () => void;
}): JSX.Element {
  // A getter, so the address follows the chip when a removal shifts it.
  const address: PartOptions = {
    get index() {
      return props.index;
    },
  };
  // The label span is built once; it reads the token's label reactively in its own JSX.
  const text = <span data-token-label="">{props.token.label}</span>;
  // Built once per chip, outside the accessor, for the same reason as the rows.
  const remove = usePart(
    props.handle,
    "input-token-remove",
    () => ({
      children: "\u00d7",
      // Runs after the primitive's click, which has already removed the token.
      onClick: () => props.onRemoved(),
    }),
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

/** A token field: committed chips, one text input, and an optional suggestion list. */
export function TokenInput(props: TokenInputProps): JSX.Element {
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
    ...(local.onTokensChange === undefined ? {} : { onTokensChange: local.onTokensChange }),
    ...(local.onInput === undefined ? {} : { onInput: local.onInput }),
    ...(local.onInputValueChange === undefined
      ? {}
      : { onInputValueChange: local.onInputValueChange }),
    ...(local.onQueryChange === undefined ? {} : { onQueryChange: local.onQueryChange }),
  });

  const handle = usePrimitive(tokenInputPrimitive, options);

  let root: HTMLElement | undefined;
  let field: HTMLInputElement | undefined;

  const focusField = (): void => {
    field?.focus();
  };

  /** Focuses the chip the primitive's tab stop names. */
  const focusChip = (): void => {
    const id = handle.api.focusId();
    if (root === undefined || id === "") {
      return;
    }
    for (const chip of root.querySelectorAll<HTMLElement>("[data-token]")) {
      if (chip.getAttribute("data-token-id") === id) {
        chip.focus();
        return;
      }
    }
  };

  /**
   * Runs after the primitive's keydown on the chips row. A removal leaves focus on the
   * input; an arrow, Home or End that the primitive handled moves focus to its chip.
   */
  const afterChipsKey = (event: Event): void => {
    if (!event.defaultPrevented) {
      return;
    }
    const key = (event as KeyboardEvent).key;
    if (key === "Delete" || key === "Backspace") {
      focusField();
      return;
    }
    focusChip();
  };

  /** Puts the host's text back when the host refused the typed text. */
  const restoreText = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }
    const expected = handle.api.inputValue();
    if (target.value !== expected) {
      target.value = expected;
    }
  };

  // Built once: `For` follows the token list, so a rebuild never drops a focused chip.
  const chipRows = (
    <For each={local.tokens ?? NO_TOKENS}>
      {(token, index) => (
        <TokenChip handle={handle} index={index()} token={token} onRemoved={focusField} />
      )}
    </For>
  );

  const chips = usePart(handle, "chips", () => ({
    onKeyDown: afterChipsKey,
    children: chipRows,
  }));

  const editor = usePart(handle, "input-editor", () => ({
    ref: (node: HTMLInputElement | null) => {
      field = node ?? undefined;
    },
    onInput: restoreText,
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
        ref: (node: HTMLElement | null) => {
          root = node ?? undefined;
          assignRef(hostRef, node);
        },
        children: [chips, editor, listbox],
      };
    },
    local.render,
  );
}
