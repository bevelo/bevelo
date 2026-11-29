<script lang="ts">
  // The Svelte adapter for `TokenInput` on the headless path: the primitive
  // owns the token machine, the suggestion window and the keyboard contract;
  // Svelte owns the chips. Focus is the machine's: a prevented default inside
  // the chips is it saying where the ring goes.
  import { tokenInputPrimitive } from "@ui-kit/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte";

  const NO_TOKENS: readonly never[] = [];
  const NO_SUGGESTIONS: readonly string[] = [];

  let {
    tokens = NO_TOKENS, inputValue = undefined, disabled = undefined,
    label = "", placeholder = "", suggestions = NO_SUGGESTIONS,
    onchange = undefined, ontokenschange = undefined, oninput = undefined,
    oninputvaluechange = undefined, onquerychange = undefined,
    onChange = undefined, onTokensChange = undefined, onInput = undefined,
    onInputValueChange = undefined, onQueryChange = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(tokenInputPrimitive, () => ({
    tokens, inputValue, disabled, label, placeholder, suggestions,
    onChange: onChange ?? onchange,
    onTokensChange: onTokensChange ?? ontokenschange,
    onInput: onInput ?? oninput,
    onInputValueChange: onInputValueChange ?? oninputvaluechange,
    onQueryChange: onQueryChange ?? onquerychange,
  } as never));

  const api = handle.api as {
    visibleOptions(): readonly string[];
    focusId(): string;
  };

  let editorNode = $state<HTMLInputElement | null>(null);

  function focusEditor(): void {
    editorNode?.focus();
  }

  function focusChip(container: Element, id: string): void {
    if (id === "") {
      return;
    }
    for (const candidate of container.querySelectorAll<HTMLElement>('[data-part="input-token"]')) {
      if (candidate.getAttribute("data-token-id") === id) {
        candidate.focus();
        return;
      }
    }
  }

  function chipsKeydown(event: KeyboardEvent & { currentTarget: Element }): void {
    if (!event.defaultPrevented) {
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      focusEditor();
      return;
    }
    focusChip(event.currentTarget, api.focusId());
  }

  const root = $derived(handle.part("root"));
  const chips = $derived(handle.part("chips"));
  const editor = $derived(handle.part("input-editor"));
  const listbox = $derived(handle.part("listbox"));

  const tokenList = $derived(tokens as readonly { id: string; label: string }[]);
  const visible = $derived.by(() => {
    handle.revision;
    return api.visibleOptions();
  });
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if chips}
      <svelte:element this={chips.tag} use:bindPartAction={{ handle: handle as never, name: "chips", revision: handle.revision }} {...partProps(chips, { onkeydown: chipsKeydown })}>
        {#each tokenList as token, index (token.id)}
          {@const chip = handle.part("input-token", { index })}
          {@const remove = handle.part("input-token-remove", { index })}
          {#if chip}
            <svelte:element this={chip.tag} {...partProps(chip)}><span data-token-label="">{token.label}</span>{#if remove}<svelte:element this={remove.tag} {...partProps(remove, { onclick: focusEditor })}>×</svelte:element>{/if}</svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
    {#if editor}<svelte:element this={editor.tag} bind:this={editorNode} use:bindPartAction={{ handle: handle as never, name: "input-editor", revision: handle.revision }} {...partProps(editor)}></svelte:element>{/if}
    {#if listbox}
      <svelte:element this={listbox.tag} {...partProps(listbox)}>
        {#each visible as option, index (index)}
          {@const optionPart = handle.part("option", { index })}
          {#if optionPart}<svelte:element this={optionPart.tag} {...partProps(optionPart)}>{option}</svelte:element>{/if}
        {/each}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
