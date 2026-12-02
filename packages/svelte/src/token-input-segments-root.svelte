<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { SegmentToken, TokenSegments, TokenSegmentsChangeDetails } from "@bevelo/core";

  /** Props for the composed TokenInput: mixed text and token segments. */
  export type TokenInputSegmentsRootProps = Omit<HTMLAttributes<HTMLDivElement>, "onchange" | "onsubmit"> & {
    /** Controlled segments; bindable. Left out, the field keeps its own. */
    value?: TokenSegments | undefined;
    /** The segments an uncontrolled field starts with. */
    defaultValue?: TokenSegments | undefined;
    disabled?: boolean | undefined;
    readOnly?: boolean | undefined;
    label?: string | undefined;
    onChange?: ((value: TokenSegments, details: TokenSegmentsChangeDetails) => void) | undefined;
    /** Enter in the editor: the segments and the editor's text. */
    onSubmit?: ((value: TokenSegments) => void) | undefined;
    /** Renders one token, usually a `TokenInputToken` with a `TokenInputTokenRemove`. */
    token?: Snippet<[SegmentToken]> | undefined;
    children: Snippet;
  };
</script>

<script lang="ts">
  // The composed root: creates core's segment store, shares it with the parts,
  // and renders the text and the tokens ahead of the host's children.
  import { onDestroy } from "svelte";
  import { createTokenSegments } from "@bevelo/core";
  import TokenInputToken from "./token-input-token.svelte";
  import TokenInputTokenRemove from "./token-input-token-remove.svelte";
  import TokenScope from "./token-input-token-scope.svelte";
  import { setTokenSegmentsScope } from "./token-segments-scope.svelte.js";

  let {
    value = $bindable(),
    defaultValue,
    disabled = false,
    readOnly = false,
    label = "",
    onChange,
    onSubmit,
    token,
    children,
    ...rest
  }: TokenInputSegmentsRootProps = $props();

  let editor: HTMLInputElement | null = null;
  let version = $state(0);
  // Captured once: the store reads the controlled value through `read` from then on.
  const controlled = value !== undefined;
  const store = createTokenSegments({
    // svelte-ignore state_referenced_locally
    defaultValue,
    editor: () => editor,
    read: () => ({
      value: controlled ? (value ?? []) : undefined,
      disabled,
      readOnly,
      onChange: (next, details) => {
        if (controlled) value = next;
        onChange?.(next, details);
      },
    }),
  });
  onDestroy(store.subscribe(() => (version += 1)));

  setTokenSegmentsScope({
    store,
    track: () => void version,
    disabled: () => disabled,
    readOnly: () => readOnly,
    setEditor: (next) => (editor = next),
    focusEditor: () => editor?.focus(),
    submit: () => onSubmit?.(store.submitValue()),
  });

  const segments = $derived.by(() => {
    void version;
    void value;
    return store.value();
  });

  /** The segments' api: read, insert, update, remove, undo, clear and focus. */
  export function api() {
    return {
      getValue: store.value,
      getLabel: store.label,
      insert: store.insert,
      updateToken: store.updateToken,
      removeToken: store.removeToken,
      undo: store.undo,
      clear: store.clear,
      focus: () => editor?.focus(),
    };
  }
</script>

<!-- svelte-ignore a11y_role_supports_aria_props -->
<div
  {...rest}
  role="group"
  data-slot="token-input"
  aria-label={label || undefined}
  aria-disabled={disabled ? "true" : undefined}
  aria-readonly={readOnly ? "true" : undefined}
  data-disabled={disabled ? "" : undefined}
  data-readonly={readOnly ? "" : undefined}
>
  {#each segments as segment, index (typeof segment === "string" ? `text-${index}` : (segment.id ?? index))}
    {#if typeof segment === "string"}
      <span data-part="input-text">{segment}</span>
    {:else}
      <TokenScope token={segment}>
        {#if token}{@render token(segment)}{:else}<TokenInputToken>{segment.label}<TokenInputTokenRemove /></TokenInputToken>{/if}
      </TokenScope>
    {/if}
  {/each}
  {@render children()}
</div>
