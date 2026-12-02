<script lang="ts">
  import Combobox from "../src/combobox.svelte";
  import ComboboxChip from "../src/combobox-chip.svelte";
  import ComboboxChipRemove from "../src/combobox-chip-remove.svelte";
  import ComboboxChips from "../src/combobox-chips.svelte";
  import ComboboxChipsOverflow from "../src/combobox-chips-overflow.svelte";
  import ComboboxClear from "../src/combobox-clear.svelte";
  import ComboboxContent from "../src/combobox-content.svelte";
  import ComboboxCreate from "../src/combobox-create.svelte";
  import ComboboxEmpty from "../src/combobox-empty.svelte";
  import ComboboxGroup from "../src/combobox-group.svelte";
  import ComboboxGroupLabel from "../src/combobox-group-label.svelte";
  import ComboboxInput from "../src/combobox-input.svelte";
  import ComboboxItem from "../src/combobox-item.svelte";
  import ComboboxItemIcon from "../src/combobox-item-icon.svelte";
  import ComboboxItemIndicator from "../src/combobox-item-indicator.svelte";
  import ComboboxItemText from "../src/combobox-item-text.svelte";
  import ComboboxLabel from "../src/combobox-label.svelte";
  import ComboboxList from "../src/combobox-list.svelte";
  import ComboboxSelectAll from "../src/combobox-select-all.svelte";
  import ComboboxSeparator from "../src/combobox-separator.svelte";
  import ComboboxStatus from "../src/combobox-status.svelte";
  import ComboboxTrigger from "../src/combobox-trigger.svelte";
  import ComboboxValue from "../src/combobox-value.svelte";
  import ComboboxValueIcon from "../src/combobox-value-icon.svelte";

  let {
    variant = "basic",
    value = $bindable(),
    onCreate,
    ...rest
  }: { variant?: string; value?: string | readonly string[] | null | undefined; onCreate?: (query: string) => unknown; [key: string]: unknown } = $props();

  const cities = [
    { value: "berlin", label: "Berlin" },
    { value: "bern", label: "Bern" },
    { value: "oslo", label: "Oslo" },
  ];
  let combobox: Combobox | undefined = $state();

  export function api() {
    return combobox?.api();
  }
</script>

{#snippet rows()}
  {#each cities as city (city.value)}
    <ComboboxItem value={city.value} label={city.label}>
      <ComboboxItemText />
      <ComboboxItemIndicator>✓</ComboboxItemIndicator>
    </ComboboxItem>
  {/each}
{/snippet}

<Combobox bind:this={combobox} bind:value {...rest as Record<string, unknown>}>
  {#if variant === "compound"}
    <ComboboxLabel>City</ComboboxLabel>
    <ComboboxValueIcon>★</ComboboxValueIcon>
    <ComboboxInput />
    <ComboboxTrigger>{#snippet children(state)}{state.open ? "close" : "open"}{/snippet}</ComboboxTrigger>
    <ComboboxClear />
    <ComboboxContent>
      <ComboboxList>{@render rows()}</ComboboxList>
      <ComboboxEmpty>Nothing</ComboboxEmpty>
      <ComboboxStatus>{#snippet children(state)}{state.count} results{/snippet}</ComboboxStatus>
    </ComboboxContent>
  {:else if variant === "multiple"}
    <ComboboxChips>
      <ComboboxValue>
        {#snippet children(state)}
          {#each state.values as chip, index (chip)}
            <ComboboxChip value={chip}>{state.labels[index]}<ComboboxChipRemove aria-label="Remove" /></ComboboxChip>
          {/each}
        {/snippet}
      </ComboboxValue>
      <ComboboxChipsOverflow>{#snippet children(state)}{state.count} chosen{/snippet}</ComboboxChipsOverflow>
    </ComboboxChips>
    <ComboboxInput />
    <ComboboxContent>
      <ComboboxSelectAll />
      <ComboboxList>{@render rows()}</ComboboxList>
    </ComboboxContent>
  {:else if variant === "create"}
    <ComboboxInput />
    <ComboboxContent>
      <ComboboxList>{@render rows()}</ComboboxList>
      <ComboboxCreate {onCreate}>{#snippet children(state)}{state.pending ? "Adding…" : `Add ${state.query}`}{/snippet}</ComboboxCreate>
    </ComboboxContent>
  {:else if variant === "items"}
    <ComboboxValue />
    <ComboboxInput />
    <ComboboxContent>
      <ComboboxList>
        {#snippet children(state)}
          {#each state.items as item (String(item))}
            <ComboboxItem value={String(item)}>{String(item)}</ComboboxItem>
          {/each}
        {/snippet}
      </ComboboxList>
    </ComboboxContent>
  {:else if variant === "custom"}
    <ComboboxInput />
    <ComboboxContent>
      <ComboboxList>
        {#each cities as city (city.value)}
          <ComboboxItem value={city.value} label={city.label} disabled={city.value === "oslo"}>
            {#snippet children(state)}
              <ComboboxItemIcon mirror>→</ComboboxItemIcon>
              <ComboboxItemText>
                {#snippet children(text)}{#each text.segments as segment, index (index)}{#if segment.match}<mark>{segment.text}</mark>{:else}{segment.text}{/if}{/each}{/snippet}
              </ComboboxItemText>
              {state.disabled ? " (off)" : ""}
              <ComboboxItemIndicator>✓</ComboboxItemIndicator>
            {/snippet}
          </ComboboxItem>
        {/each}
      </ComboboxList>
    </ComboboxContent>
  {:else if variant === "groups"}
    <ComboboxInput />
    <ComboboxContent>
      <ComboboxList>
        <ComboboxGroup>
          <ComboboxGroupLabel>Germany</ComboboxGroupLabel>
          <ComboboxItem value="berlin">Berlin</ComboboxItem>
        </ComboboxGroup>
        <ComboboxSeparator />
        <ComboboxGroup>
          <ComboboxGroupLabel>Norway</ComboboxGroupLabel>
          <ComboboxItem value="oslo">Oslo</ComboboxItem>
        </ComboboxGroup>
      </ComboboxList>
    </ComboboxContent>
  {:else}
    <ComboboxInput />
    <ComboboxContent>
      <ComboboxList>{@render rows()}</ComboboxList>
    </ComboboxContent>
  {/if}
</Combobox>
