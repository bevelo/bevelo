<script lang="ts">
  // The Svelte adapter for `Listbox` on the headless path: the primitive owns
  // the selection machine and the typeahead; Svelte owns the rows. A row click
  // hands focus back to the root so the typeahead keeps working.
  import { listboxPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const EMPTY_OPTIONS: readonly never[] = [];

  interface OptionRow {
    value: string;
    label: string;
    disabled?: boolean;
    icon?: Child;
  }

  let {
    value = undefined, defaultValue = undefined, multiple = undefined,
    disabled = undefined, label = undefined, options = EMPTY_OPTIONS,
    indicator = undefined, id = undefined,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(listboxPrimitive, () => ({
    value, defaultValue, multiple, disabled, label, options, indicator, id,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never), _uid);

  const api = handle.api as {
    sections(): readonly {
      group?: string;
      options: readonly { index: number; option: OptionRow }[];
    }[];
  };

  const root = $derived(handle.part("root"));
  const sections = $derived.by(() => {
    handle.revision;
    return api.sections();
  });
</script>

{#snippet row(entry: { index: number; option: OptionRow })}
  {@const option = handle.part("option", { index: entry.index })}
  {@const iconPart = handle.part("icon", { index: entry.index })}
  {@const indicatorPart = handle.part("indicator", { index: entry.index })}
  {#if option}
    <svelte:element this={option.tag} use:bindPartAction={{ handle: handle as never, name: "option", address: { index: entry.index }, revision: handle.revision }} {...partProps(option)}>{#if iconPart && entry.option.icon !== undefined}<svelte:element this={iconPart.tag} {...partProps(iconPart)}><Describe node={entry.option.icon} /></svelte:element>{/if}{entry.option.label}{#if indicatorPart}<svelte:element this={indicatorPart.tag} {...partProps(indicatorPart)}>✓</svelte:element>{/if}</svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#each sections as section, index (section.group ?? "section:" + index)}
      {#if section.group === undefined}
        {#each section.options as entry (entry.option.value)}
          {@render row(entry)}
        {/each}
      {:else}
        {@const group = handle.part("group", { index })}
        {#if group}
          <svelte:element this={group.tag} {...partProps(group)}>
            {#each section.options as entry (entry.option.value)}
              {@render row(entry)}
            {/each}
          </svelte:element>
        {/if}
      {/if}
    {/each}
  </svelte:element>
{/if}
