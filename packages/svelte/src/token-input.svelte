<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveToken, PrimitiveTokenInputOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `TokenInput`. `tokens` and `inputValue` are bindable. */
  export interface TokenInputProps
    extends PrimitiveProps<
      PrimitiveTokenInputOptions,
      {
        /** Renders a chip's content inside its chip; the token's label when left out. */
        token?: Snippet<[PrimitiveToken]> | undefined;
        /** Renders a suggestion inside its option; the suggestion text when left out. */
        option?: Snippet<[string]> | undefined;
        /** The remove button's mark on each chip. */
        removeIcon?: string | Snippet | undefined;
        /** Shows the tokens but refuses every add and remove, staying focusable. */
        readOnly?: boolean | undefined;
        /** Enter in an empty editor: the tokens, as `{ id, type, value, label }` values. */
        onSubmit?: ((value: { id: string; type: string; value: string; label: string }[]) => void) | undefined;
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

  const NO_TOKENS: readonly PrimitiveToken[] = [];

  let {
    tokens = $bindable(NO_TOKENS),
    inputValue = $bindable(),
    token,
    option,
    removeIcon = "×",
    readOnly = false,
    onSubmit,
    ...rest
  }: TokenInputProps = $props();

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
        reportTokens?.(next);
      },
      onInput: (next: string) => {
        inputValue = next;
        reportInput?.(next);
      },
    };
  }, _uid);

  let editorElement: HTMLInputElement | undefined = $state();
  const kernel = handle.api as PrimitiveTokenInputApi;

  /** The primitive's api plus `getValue`, `getLabel`, `removeToken` and `focus`. */
  export function api() {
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
    onSubmit?.(tokenValues(kernel.tokens()));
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

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if chips}
      <svelte:element this={chips.tag} use:bindPartAction={{ handle, name: "chips", revision: handle.revision }} {...partProps(chips)}>
        {#each tokens as entry, index (entry.id)}
          {@const chip = handle.part("input-token", { index })}
          {@const remove = handle.part("input-token-remove", { index })}
          {#if chip}
            <svelte:element this={chip.tag} {...partProps(chip)}><span data-token-label="">{#if token}{@render token(entry)}{:else}{entry.label}{/if}</span>{#if remove}<svelte:element this={remove.tag} {...partProps(remove, readOnly ? { disabled: true } : {})}>{#if typeof removeIcon === "function"}{@render removeIcon()}{:else}{removeIcon}{/if}</svelte:element>{/if}</svelte:element>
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
