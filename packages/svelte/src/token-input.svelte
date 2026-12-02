<script module lang="ts">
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
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  const NO_TOKENS: readonly PrimitiveToken[] = [];

  let {
    tokens = $bindable(NO_TOKENS),
    inputValue = $bindable(),
    token,
    option,
    removeIcon = "×",
    ...rest
  }: TokenInputProps = $props();

  const split = $derived(splitOptions(tokenInputPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(tokenInputPrimitive, () => {
    const reportTokens = split.options.onChange ?? split.options.onTokensChange;
    const reportInput = split.options.onInput ?? split.options.onInputValueChange;
    return {
      ...split.options,
      tokens,
      inputValue,
      onChange: (next: readonly PrimitiveToken[]) => {
        tokens = next;
        reportTokens?.(next);
      },
      onTokensChange: undefined,
      onInput: (next: string) => {
        inputValue = next;
        reportInput?.(next);
      },
      onInputValueChange: undefined,
    };
  }, _uid);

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
            <svelte:element this={chip.tag} {...partProps(chip)}><span data-token-label="">{#if token}{@render token(entry)}{:else}{entry.label}{/if}</span>{#if remove}<svelte:element this={remove.tag} {...partProps(remove)}>{#if typeof removeIcon === "function"}{@render removeIcon()}{:else}{removeIcon}{/if}</svelte:element>{/if}</svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
    {#if editor}<svelte:element this={editor.tag} use:bindPartAction={{ handle, name: "input-editor", revision: handle.revision }} {...partProps(editor)}></svelte:element>{/if}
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
