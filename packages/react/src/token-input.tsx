/**
 * @stable
 */
import { createElement, Fragment, useCallback, useRef } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactElement, ReactNode, Ref } from "react";
import { tokenInputPrimitive } from "@ui-kit/core/primitives/token-input";
import type {
  PrimitiveToken,
  PrimitiveTokenInputApi,
  PrimitiveTokenInputOptions,
  PrimitiveTokenInputState,
} from "@ui-kit/core/primitives/token-input";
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
// `onChange` (older `onTokensChange`) reports the next token list; the host owns what
// follows, so a refused token never appears on its own.

/** Props for `TokenInput`. */
export type TokenInputProps = {
  /** The committed tokens; the host owns this list. */
  tokens?: readonly PrimitiveToken[] | undefined;
  /** Controlled input text. Left out, the field keeps its own copy. */
  inputValue?: string | undefined;
  disabled?: boolean | undefined;
  /** Accessible name of the field. */
  label?: string | undefined;
  placeholder?: string | undefined;
  /** Candidate labels for the suggestion listbox. */
  suggestions?: readonly string[] | undefined;
  /** Reports the next token list. */
  onChange?: ((tokens: readonly PrimitiveToken[]) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onTokensChange?: ((tokens: readonly PrimitiveToken[]) => void) | undefined;
  /** Reports the input text on every edit. */
  onInput?: ((value: string) => void) | undefined;
  /** Older name for `onInput`; folded by the kernel, one call per gesture. */
  onInputValueChange?: ((value: string) => void) | undefined;
  /** Reports the same text as `onInput`, for hosts that only want the query. */
  onQueryChange?: ((query: string) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | { current: unknown } | null | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type TokenHandle = HeadlessHandle<
  PrimitiveTokenInputOptions,
  PrimitiveTokenInputState,
  PrimitiveTokenInputApi
>;

const NO_TOKENS: readonly PrimitiveToken[] = [];
const NO_SUGGESTIONS: readonly string[] = [];

/** Focuses the chip whose `data-token-id` is the new tab stop. */
function focusChip(group: Element, id: string): void {
  if (id === "") {
    return;
  }
  for (const candidate of group.querySelectorAll<HTMLElement>('[data-part="input-token"]')) {
    if (candidate.getAttribute("data-token-id") === id) {
      candidate.focus();
      return;
    }
  }
}

/** One committed chip: its label and its remove button. */
function TokenChip(props: {
  readonly handle: TokenHandle;
  readonly index: number;
  readonly label: string;
  readonly onRemoved: () => void;
}): ReactNode {
  const { handle, index, label, onRemoved } = props;
  // The remove button's own click removes the token (kit first); the host's click
  // then returns focus to the field, as the view-based component did.
  const remove = usePart(
    handle as never,
    "input-token-remove",
    { children: "\u00d7", onClick: () => onRemoved() },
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

export function TokenInput(props: TokenInputProps): ReactElement {
  const {
    tokens = NO_TOKENS,
    inputValue,
    disabled = false,
    label = "",
    placeholder = "",
    suggestions = NO_SUGGESTIONS,
    onChange,
    onTokensChange,
    onInput,
    onInputValueChange,
    onQueryChange,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const handle = usePrimitive(tokenInputPrimitive, {
    tokens,
    disabled,
    label,
    placeholder,
    suggestions,
    ...(inputValue === undefined ? {} : { inputValue }),
    ...(onChange === undefined ? {} : { onChange }),
    ...(onTokensChange === undefined ? {} : { onTokensChange }),
    ...(onInput === undefined ? {} : { onInput }),
    ...(onInputValueChange === undefined ? {} : { onInputValueChange }),
    ...(onQueryChange === undefined ? {} : { onQueryChange }),
  });

  const editorRef = useRef<HTMLInputElement | null>(null);
  const setEditor = useCallback((node: HTMLInputElement | null) => {
    editorRef.current = node;
  }, []);
  const focusEditor = useCallback(() => {
    editorRef.current?.focus();
  }, []);

  const chips = usePart(handle as never, "chips", {
    // Runs after the primitive's chip keydown. Delete or Backspace on a chip removed
    // it, so focus goes back to the field; an arrow or Home/End moved the tab stop,
    // so focus follows it.
    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => {
      if (!event.nativeEvent.defaultPrevented) {
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        focusEditor();
        return;
      }
      focusChip(event.currentTarget, handle.api.focusId());
    },
    children: tokens.map((token, index) =>
      createElement(TokenChip, {
        key: token.id,
        handle,
        index,
        label: token.label,
        onRemoved: focusEditor,
      }),
    ),
  });

  const editor = usePart(handle as never, "input-editor", { ref: setEditor });

  // The rows are created for the visible suggestions; the primitive decides whether
  // the listbox exists at all.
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

export { TokenInputRoot, TokenInputInputToken, TokenInputInputTokenRemove, TokenInputInput, TokenInputInputEditor } from "./token-input-parts";
export type { TokenInputRootProps } from "./token-input-parts";
