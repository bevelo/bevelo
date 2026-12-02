<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { ListboxOption, PrimitiveListboxOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One option row's state, as the `item` snippet receives it. */
  export interface ListboxOptionState {
    readonly index: number;
    readonly value: string;
    readonly label: string;
    readonly disabled: boolean;
    readonly selected: boolean;
    readonly active: boolean;
  }

  /** Props for `Listbox`. `value` is bindable. */
  export interface ListboxProps
    extends PrimitiveProps<
      PrimitiveListboxOptions,
      {
        /** Renders an option's content in place of its label text. */
        item?: Snippet<[ListboxOption, ListboxOptionState]> | undefined;
        /** The selected row's mark inside the indicator part. */
        checkmark?: string | Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Listbox` on the headless path: the primitive owns
  // the selection machine and the typeahead; Svelte owns the rows. A row click
  // hands focus back to the root so the typeahead keeps working.
  import { listboxPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { value = $bindable(), item, checkmark = "✓", ...rest }: ListboxProps = $props();

  const split = $derived(splitOptions(listboxPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(listboxPrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    return {
      ...split.options,
      value,
      onChange: (next: string | string[] | undefined) => {
        value = next;
        report?.(next);
      },
      onValueChange: undefined,
    };
  }, _uid);

  const api = handle.api;

  const root = $derived(handle.part("root"));
  const sections = $derived.by(() => {
    handle.revision;
    return api.sections();
  });
</script>

{#snippet row(entry: { index: number; option: ListboxOption })}
  {@const option = handle.part("option", { index: entry.index })}
  {@const iconPart = handle.part("icon", { index: entry.index })}
  {@const indicatorPart = handle.part("indicator", { index: entry.index })}
  {#if option}
    <svelte:element this={option.tag} use:bindPartAction={{ handle, name: "option", address: { index: entry.index }, revision: handle.revision }} {...partProps(option)}>{#if iconPart && entry.option.icon !== undefined}<svelte:element this={iconPart.tag} {...partProps(iconPart)}><Describe node={entry.option.icon} /></svelte:element>{/if}{#if item}{@render item(entry.option, option.state as unknown as ListboxOptionState)}{:else}{entry.option.label}{/if}{#if indicatorPart}<svelte:element this={indicatorPart.tag} {...partProps(indicatorPart)}>{#if typeof checkmark === "function"}{@render checkmark()}{:else}{checkmark}{/if}</svelte:element>{/if}</svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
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
