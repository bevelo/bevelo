<script lang="ts">
  import Command from "../src/command.svelte";
  import CommandEmpty from "../src/command-empty.svelte";
  import CommandGroup from "../src/command-group.svelte";
  import CommandInput from "../src/command-input.svelte";
  import CommandItem from "../src/command-item.svelte";
  import CommandItemText from "../src/command-item-text.svelte";
  import CommandList from "../src/command-list.svelte";
  import CommandPage from "../src/command-page.svelte";
  import CommandShortcut from "../src/command-shortcut.svelte";
  import CommandStatus from "../src/command-status.svelte";
  import type { CommandApi } from "../src/command-inline.svelte.js";

  let {
    scenario,
    onRun,
    onHighlight,
    onPagesChange,
    onPageChange,
    onSelect,
    status = "idle",
  }: {
    scenario: "compound" | "highlight" | "pages" | "status" | "items" | "item-state";
    onRun?: (id: string) => void;
    onHighlight?: (value: string | undefined, details: { readonly index: number }) => void;
    onPagesChange?: (pages: string[]) => void;
    onPageChange?: (page: string | undefined) => void;
    onSelect?: (value: string) => unknown;
    status?: string;
  } = $props();

  let palette = $state<{ api(): CommandApi }>();
  let pages = $state<string[]>([]);

  /** The mounted list's api, for the test. */
  export function api(): CommandApi {
    return palette!.api();
  }
</script>

{#if scenario === "compound"}
  <Command bind:this={palette} {onRun}>
    <CommandInput aria-label="Search" />
    <CommandEmpty>No results</CommandEmpty>
    <CommandList>
      <CommandGroup label="Navigation">
        <CommandItem value="home">Go home</CommandItem>
        <CommandItem value="inbox" shortcut="mod+i">Open inbox<CommandShortcut /></CommandItem>
      </CommandGroup>
      <CommandGroup label="Account">
        <CommandItem value="calc" disabled>Calculator</CommandItem>
        <CommandItem value="out">Sign out</CommandItem>
      </CommandGroup>
    </CommandList>
  </Command>
{:else if scenario === "highlight"}
  <Command bind:this={palette} {onHighlight}>
    <CommandInput />
    <CommandList>
      {#each ["a", "b", "c"] as value (value)}<CommandItem {value}>{value}</CommandItem>{/each}
    </CommandList>
  </Command>
{:else if scenario === "pages"}
  <Command
    bind:this={palette}
    bind:pages
    {onRun}
    onPagesChange={(next) => onPagesChange?.(next)}
    {onPageChange}
  >
    <CommandInput />
    <CommandList>
      <CommandPage><CommandItem value="theme" page="theme">Change theme…</CommandItem></CommandPage>
      <CommandPage value="theme">
        {#each ["light", "dark", "system"] as value (value)}<CommandItem {value}>{value}</CommandItem>{/each}
      </CommandPage>
    </CommandList>
  </Command>
{:else if scenario === "status"}
  <Command bind:this={palette} {status} filter={false}>
    <CommandInput />
    <CommandStatus>
      {#snippet children(state)}{state.loading ? "Searching…" : `${state.count} issues`}{/snippet}
    </CommandStatus>
    <CommandEmpty when={(state) => state.empty && !state.loading}>
      {#snippet children(state)}No issues match “{state.query}”.{/snippet}
    </CommandEmpty>
    <CommandList />
  </Command>
{:else if scenario === "items"}
  <Command bind:this={palette} items={["Alpha", { value: "b", label: "Beta" }]}>
    <CommandList>
      {#snippet children({ items })}
        {#each items as entry, index (index)}
          {#if typeof entry === "string"}
            <CommandItem value={entry}>{entry}</CommandItem>
          {:else if "value" in entry}
            <CommandItem value={entry.value}>{entry.label}</CommandItem>
          {/if}
        {/each}
      {/snippet}
    </CommandList>
  </Command>
{:else}
  <Command bind:this={palette}>
    <CommandInput />
    <CommandList>
      <CommandItem value="sync" {onSelect}>
        {#snippet children(state)}
          <CommandItemText>
            {#snippet children({ segments })}{#each segments as segment, index (index)}{#if segment.match}<strong>{segment.text}</strong>{:else}{segment.text}{/if}{/each}{/snippet}
          </CommandItemText>
          {#if state.pending}<i>busy</i>{:else if state.error !== undefined}<em>failed</em>{/if}
        {/snippet}
      </CommandItem>
    </CommandList>
  </Command>
{/if}
