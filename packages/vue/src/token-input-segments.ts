// The composed TokenInput on Vue: mixed text and token segments. `TokenInput`
// given a default slot switches to this form; core's segment store owns the
// value, the undo stack and the editor keys, and this file renders the
// segments and routes the editor and the remove buttons into the store.
//
// The parts read the store through `inject`, so they can sit anywhere under the
// root; each token's own parts read the token from a scope around it.
//
// @stable — follows semver.

import { defineComponent, h, inject, onBeforeUnmount, provide, ref } from "vue";
import type { InjectionKey, PropType, Ref, VNodeChild } from "vue";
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

/** One token inside a segment value. */
export type Token = SegmentToken;
/** Plain text or a token. */
export type TokenInputSegment = TokenSegment;
/** Mixed text and token segments, in reading order. */
export type TokenInputValue = TokenSegments;
/** A serializer/parser pair converting tokens to and from plain text. */
export type TokenCodec<Value = Token> = TokenSegmentCodec<Value>;
/** What `change` reports next to the segments. */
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

/** The api the composed `TokenInput` exposes. */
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

interface Scope {
  readonly store: TokenSegmentsStore;
  readonly version: Ref<number>;
  readonly editor: Ref<HTMLInputElement | null>;
  readonly disabled: () => boolean;
  readonly readOnly: () => boolean;
  readonly submit: () => void;
}

const SCOPE: InjectionKey<Scope> = Symbol("token-input-segments");
const TOKEN: InjectionKey<() => Token> = Symbol("token-input-token");

/** The props the composed root reads. */
export interface TokenInputSegmentsProps {
  readonly modelValue?: unknown;
  readonly value?: unknown;
  readonly defaultValue?: unknown;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly label?: string | undefined;
}

type Emit = (event: string, ...args: unknown[]) => void;

/** Provides one token to the parts inside it. */
const TokenScope = defineComponent({
  name: "TokenInputTokenScope",
  props: { token: { type: Object as PropType<Token>, required: true } },
  setup(props, { slots }) {
    provide(TOKEN, () => props.token);
    return () => slots.default?.();
  },
});

/**
 * The composed root's setup: creates the store, provides it, exposes its api
 * and returns the render function for the root and its segments.
 */
export function setupTokenInputSegments(
  props: TokenInputSegmentsProps,
  emit: Emit,
  attrs: Record<string, unknown>,
  slots: { default?: () => VNodeChild; token?: (props: { token: Token; index: number }) => VNodeChild },
  expose: (exposed: Record<string, unknown>) => void,
): () => VNodeChild {
  const version = ref(0);
  const editor = ref<HTMLInputElement | null>(null);
  const store = createTokenSegments({
    defaultValue: props.defaultValue as TokenSegments | undefined,
    editor: () => editor.value,
    read: () => ({
      value: (props.modelValue ?? props.value) as TokenSegments | undefined,
      disabled: props.disabled,
      readOnly: props.readOnly,
      onChange: (next, details) => {
        emit("change", next, details);
        emit("update:modelValue", next);
        emit("update:value", next);
      },
    }),
  });
  onBeforeUnmount(store.subscribe(() => version.value++));
  const api: TokenInputSegmentsApi = {
    getValue: store.value,
    getLabel: store.label,
    insert: store.insert,
    updateToken: store.updateToken,
    removeToken: store.removeToken,
    undo: store.undo,
    clear: store.clear,
    focus: () => editor.value?.focus(),
  };
  expose({ api });
  provide(SCOPE, {
    store,
    version,
    editor,
    disabled: () => props.disabled === true,
    readOnly: () => props.readOnly === true,
    submit: () => emit("submit", store.submitValue()),
  });

  return () => {
    void version.value;
    const host: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "onInput" || key === "onChange" || key === "onSubmit" || key === "onQueryChange") continue;
      host[key] = value;
    }
    const segments = store.value().map((segment, index) =>
      typeof segment === "string"
        ? h("span", { key: `text-${index}`, "data-part": "input-text" }, segment)
        : h(TokenScope, { key: segment.id ?? String(index), token: segment }, () =>
            slots.token?.({ token: segment, index }) ?? h(TokenInputToken, null, () => [segment.label, h(TokenInputTokenRemove)]),
          ),
    );
    return h(
      "div",
      {
        ...host,
        role: "group",
        "data-slot": "token-input",
        "aria-label": props.label || undefined,
        "aria-disabled": props.disabled ? "true" : undefined,
        "aria-readonly": props.readOnly ? "true" : undefined,
        ...(props.disabled ? { "data-disabled": "" } : {}),
        ...(props.readOnly ? { "data-readonly": "" } : {}),
      },
      [segments, slots.default?.()],
    );
  };
}

function useScope(part: string): Scope {
  const scope = inject(SCOPE, null);
  if (scope === null) throw new Error(`${part} must be inside a TokenInput with a default slot`);
  return scope;
}

/** The text field after the segments: Enter submits, Backspace at its start removes the token before it. */
export const TokenInputEditor = defineComponent({
  name: "TokenInputEditor",
  inheritAttrs: false,
  setup(_props, { attrs }) {
    const scope = useScope("TokenInputEditor");
    const onKeydown = (event: KeyboardEvent): void => {
      const action = scope.store.key(event);
      if (action === undefined) return;
      event.preventDefault();
      if (action.type === "submit") scope.submit();
    };
    return () => {
      void scope.version.value;
      return h("input", {
        ...attrs,
        "data-part": "input-editor",
        ...(scope.disabled() ? { disabled: true } : {}),
        ...(scope.readOnly() ? { readonly: true } : {}),
        ref: scope.editor,
        onKeydown,
      });
    };
  },
});

/** One token's element, carrying its type, id and status. */
export const TokenInputToken = defineComponent({
  name: "TokenInputToken",
  setup(_props, { slots }) {
    const token = inject(TOKEN, null);
    return () => {
      const current = token?.();
      return h(
        "span",
        {
          "data-part": "input-token",
          "data-token-type": current?.type,
          "data-token-id": current?.id,
          ...(current?.status === "pending" ? { "data-pending": "" } : {}),
          ...(current?.status === "error" ? { "data-error": "" } : {}),
        },
        slots.default?.() ?? current?.label,
      );
    };
  },
});

/** Removes the token it sits in and returns focus to the editor. */
export const TokenInputTokenRemove = defineComponent({
  name: "TokenInputTokenRemove",
  setup(_props, { slots }) {
    const scope = useScope("TokenInputTokenRemove");
    const token = inject(TOKEN, null);
    const onClick = (event: MouseEvent): void => {
      const id = token?.().id;
      if (event.defaultPrevented || id === undefined) return;
      scope.store.removeToken(id);
      scope.editor.value?.focus();
    };
    return () => {
      void scope.version.value;
      const current = token?.();
      return h(
        "button",
        {
          type: "button",
          "data-part": "input-token-remove",
          "aria-label": current ? `Remove ${current.label}` : undefined,
          ...(scope.disabled() || scope.readOnly() ? { disabled: true } : {}),
          onClick,
        },
        slots.default?.() ?? "×",
      );
    };
  },
});
