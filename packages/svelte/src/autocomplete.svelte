<script lang="ts">
  // The Svelte adapter for `Autocomplete` on the headless path: the primitive
  // owns the filter machine and the option window; Svelte owns the elements.
  // The input's live value is the machine's: a rejected edit never lands in
  // the DOM. Focus leaving the wrapper entirely closes the list.
  import { autocompletePrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const NO_OPTIONS: readonly string[] = [];

  let {
    value = undefined, defaultValue = undefined, query = undefined,
    options = NO_OPTIONS, label = "", showLabel = undefined, trigger = undefined,
    optionIcons = undefined, disabled = undefined, loading = undefined,
    filter = undefined, id = undefined, idSeed = undefined,
    onchange = undefined, onvaluechange = undefined, oninput = undefined, onquerychange = undefined,
    onChange = undefined, onValueChange = undefined, onInput = undefined, onQueryChange = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(autocompletePrimitive, () => ({
    value, defaultValue, query, options, label, showLabel, trigger, optionIcons,
    disabled, loading, filter, id, idSeed,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
    onInput: onInput ?? oninput,
    onQueryChange: onQueryChange ?? onquerychange,
  } as never), _uid);

  const api = handle.api as {
    visible(): readonly string[];
  };

  const root = $derived(handle.part("root"));
  const labelPart = $derived(handle.part("label"));
  const inputPart = $derived(handle.part("input"));
  const triggerPart = $derived(handle.part("trigger"));
  const clearPart = $derived(handle.part("clear"));
  const loadingPart = $derived(handle.part("loading"));
  const emptyPart = $derived(handle.part("empty"));
  const listbox = $derived(handle.part("listbox"));
  const popup = $derived(handle.part("popup"));

  const rows = $derived.by(() => {
    handle.revision;
    return api.visible();
  });

  const icons = $derived(optionIcons as Record<string, Child> | undefined);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{label as string}</svelte:element>{/if}
    {#if inputPart}<svelte:element this={inputPart.tag} use:bindPartAction={{ handle: handle as never, name: "input", revision: handle.revision }} {...partProps(inputPart, { onchange: () => {} })}></svelte:element>{/if}
    {#if triggerPart}<svelte:element this={triggerPart.tag} {...partProps(triggerPart)}><span aria-hidden="true">▾</span></svelte:element>{/if}
    {#if clearPart}<svelte:element this={clearPart.tag} {...partProps(clearPart)}>×</svelte:element>{/if}
    {#if popup}
      <svelte:element this={popup.tag} {...partProps(popup)}>
        {#if loadingPart}<svelte:element this={loadingPart.tag} {...partProps(loadingPart)}>Loading</svelte:element>{/if}
        {#if emptyPart}<svelte:element this={emptyPart.tag} {...partProps(emptyPart)}>No suggestions</svelte:element>{/if}
        {#if listbox}
          <svelte:element this={listbox.tag} {...partProps(listbox)}>
            {#each rows as option, index (option)}
              {@const optionPart = handle.part("option", { index })}
              {@const iconPart = handle.part("option-icon", { index })}
              {@const textPart = handle.part("option-label", { index })}
              {#if optionPart}
                <svelte:element this={optionPart.tag} use:bindPartAction={{ handle: handle as never, name: "option", address: { index }, revision: handle.revision }} {...partProps(optionPart)}>{#if iconPart && icons?.[option] !== undefined}<svelte:element this={iconPart.tag} {...partProps(iconPart)}><Describe node={icons[option] as Child} /></svelte:element>{/if}{#if textPart}<svelte:element this={textPart.tag} {...partProps(textPart)}>{option}</svelte:element>{:else}{option}{/if}</svelte:element>
              {/if}
            {/each}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
