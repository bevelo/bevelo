<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    PrimitiveToken,
    PrimitiveTokenInputOptions,
    SegmentToken,
    TokenSegments,
    TokenSegmentsChangeDetails,
  } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `TokenInput`. `tokens` and `inputValue` are bindable. */
  export interface TokenInputProps
    extends PrimitiveProps<
      PrimitiveTokenInputOptions,
      {
        /** Renders a chip's content inside its chip, or with `children` a whole token; the token's label when left out. */
        token?: Snippet<[PrimitiveToken]> | Snippet<[SegmentToken]> | undefined;
        /** With `children`: controlled mixed text and token segments; bindable. */
        value?: TokenSegments | undefined;
        /** With `children`: the segments an uncontrolled field starts with. */
        defaultValue?: TokenSegments | undefined;
        /** Composed parts (`TokenInputEditor`, ...): the field holds mixed text and token segments. */
        children?: Snippet | undefined;
        /** The next token list, or with `children` the next segments and why they changed. */
        onChange?:
          | ((tokens: readonly PrimitiveToken[]) => void)
          | ((value: TokenSegments, details: TokenSegmentsChangeDetails) => void)
          | undefined;
        /** Renders a suggestion inside its option; the suggestion text when left out. */
        option?: Snippet<[string]> | undefined;
        /** The remove button's mark on each chip. */
        removeIcon?: string | Snippet | undefined;
        /** Shows the tokens but refuses every add and remove, staying focusable. */
        readOnly?: boolean | undefined;
        /** Enter in an empty editor: the tokens, as `{ id, type, value, label }` values. */
        onSubmit?: ((value: { id: string; type: string; value: string; label: string }[]) => void) | ((value: TokenSegments) => void) | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `TokenInput` on the headless path: the primitive
  // owns the token machine, the suggestion window and the keyboard contract;
  // Svelte owns the chips. Focus is the machine's: a prevented default inside
  // the chips is it saying where the ring goes.
  import { tokenInputPrimitive } from "@bevelo/core";
  import type { PrimitiveTokenInputApi } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import TokenInputSegmentsRoot from "./token-input-segments-root.svelte";

  const NO_TOKENS: readonly PrimitiveToken[] = [];

  let {
    tokens = $bindable(NO_TOKENS),
    inputValue = $bindable(),
    token,
    option,
    removeIcon = "×",
    readOnly = false,
    onSubmit,
    value = $bindable(),
    defaultValue,
    children,
    ...rest
  }: TokenInputProps = $props();
  let segmentsRoot: TokenInputSegmentsRoot | undefined = $state();

  const tokenValues = (tokens: readonly PrimitiveToken[]) =>
  tokens.map((token) => ({ id: token.id, type: "token", value: token.id, label: token.label }));

  const split = $derived(splitOptions(tokenInputPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(tokenInputPrimitive, () => {
    const reportTokens = split.options.onChange;
    const reportInput = split.options.onInput;
    return {
      ...split.options,
      tokens,
      inputValue,
      onChange: (next: readonly PrimitiveToken[]) => {
        if (readOnly) return;
        tokens = next;
        (reportTokens as ((tokens: readonly PrimitiveToken[]) => void) | undefined)?.(next);
      },
      onInput: (next: string) => {
        inputValue = next;
        reportInput?.(next);
      },
    };
  }, _uid);

  let editorElement: HTMLInputElement | undefined = $state();
  const kernel = handle.api as PrimitiveTokenInputApi;

  /** The primitive's api plus `getValue`, `getLabel`, `removeToken` and `focus`; with `children`, the segments' api. */
  export function api() {
    if (segmentsRoot !== undefined) return segmentsRoot.api();
    return {
      ...kernel,
      getValue: () => tokenValues(kernel.tokens()),
      getLabel: () => kernel.tokens().map((entry) => entry.label).join(", "),
      removeToken: (id: string) => kernel.remove(id),
      focus: () => editorElement?.focus(),
    };
  }

  function submitOnEnter(event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.isComposing || (editorElement?.value ?? "") !== "") return;
    (onSubmit as ((value: unknown) => void) | undefined)?.(tokenValues(kernel.tokens()));
  }

  const root = $derived(handle.part("root"));
  const chips = $derived(handle.part("chips"));
  const editor = $derived(handle.part("input-editor"));
  const listbox = $derived(handle.part("listbox"));

  const visible = $derived.by(() => {
    handle.revision;
    return handle.api.visibleOptions();
  });
</script>

{#if children}
  <TokenInputSegmentsRoot
    bind:this={segmentsRoot}
    bind:value
    {defaultValue}
    {children}
    {readOnly}
    token={token as never}
    onSubmit={onSubmit as never}
    {...(rest as Record<string, unknown>)}
  />
{:else if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if chips}
      <svelte:element this={chips.tag} use:bindPartAction={{ handle, name: "chips", revision: handle.revision }} {...partProps(chips)}>
        {#each tokens as entry, index (entry.id)}
          {@const chip = handle.part("input-token", { index })}
          {@const remove = handle.part("input-token-remove", { index })}
          {#if chip}
            <svelte:element this={chip.tag} {...partProps(chip)}><span data-token-label="">{#if token}{@render (token as Snippet<[PrimitiveToken]>)(entry)}{:else}{entry.label}{/if}</span>{#if remove}<svelte:element this={remove.tag} {...partProps(remove, readOnly ? { disabled: true } : {})}>{#if typeof removeIcon === "function"}{@render removeIcon()}{:else}{removeIcon}{/if}</svelte:element>{/if}</svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
    {#if editor}<svelte:element this={editor.tag} bind:this={editorElement} use:bindPartAction={{ handle, name: "input-editor", revision: handle.revision }} {...partProps(editor, { onkeydowncapture: submitOnEnter, ...(readOnly ? { readonly: true } : {}) })}></svelte:element>{/if}
    {#if listbox}
      <svelte:element this={listbox.tag} {...partProps(listbox)}>
        {#each visible as suggestion, index (index)}
          {@const optionPart = handle.part("option", { index })}
          {#if optionPart}<svelte:element this={optionPart.tag} {...partProps(optionPart)}>{#if option}{@render option(suggestion)}{:else}{suggestion}{/if}</svelte:element>{/if}
        {/each}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
