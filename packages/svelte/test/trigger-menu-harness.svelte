<script lang="ts">
  import type { TextEditorAdapter, TriggerDefinition } from "@bevelo/core";
  import type { TriggerSessionEditor } from "@bevelo/core/trigger-session";
  import TriggerMenu from "../src/trigger-menu.svelte";
  import TriggerMenuContent from "../src/trigger-menu-content.svelte";
  import TriggerMenuEmpty from "../src/trigger-menu-empty.svelte";
  import TriggerMenuInput from "../src/trigger-menu-input.svelte";
  import TriggerMenuItem from "../src/trigger-menu-item.svelte";
  import TriggerMenuList from "../src/trigger-menu-list.svelte";
  import TriggerMenuStatus from "../src/trigger-menu-status.svelte";
  import type { TriggerMenuApi, TriggerMenuSelectDetails } from "../src/trigger-menu-inline.svelte.js";

  let {
    triggers,
    open,
    editor,
    autoHighlight,
    onSelect,
    onQueryChange,
  }: {
    triggers: readonly TriggerDefinition[];
    open?: boolean | undefined;
    editor?: TextEditorAdapter | TriggerSessionEditor | undefined;
    autoHighlight?: boolean | undefined;
    onSelect?: (value: string, details: TriggerMenuSelectDetails) => void;
    onQueryChange?:
      | ((query: string, details: { readonly trigger?: string | undefined; readonly argument?: string | undefined }) => void)
      | undefined;
  } = $props();

  let menu = $state<{ api(): TriggerMenuApi }>();

  /** The mounted menu's api, for the test. */
  export function api(): TriggerMenuApi {
    return menu!.api();
  }
</script>

<TriggerMenu bind:this={menu} {triggers} {open} {editor} {autoHighlight} {onSelect} {onQueryChange}>
  <TriggerMenuInput aria-label="Message" />
  <TriggerMenuContent>
    <TriggerMenuStatus>
      {#snippet children(state)}{state.loading ? "Loading" : `${state.count} people`}{/snippet}
    </TriggerMenuStatus>
    <TriggerMenuEmpty>
      {#snippet children(state)}Nobody matches {state.query}{/snippet}
    </TriggerMenuEmpty>
    <TriggerMenuList>
      {#snippet children({ items })}
        {#each items as entry (entry.value)}
          <TriggerMenuItem value={entry.value} label={entry.label}>{entry.label}</TriggerMenuItem>
        {/each}
      {/snippet}
    </TriggerMenuList>
  </TriggerMenuContent>
</TriggerMenu>
