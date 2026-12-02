<!--
  A navigation menu whose triggers and open panel are the host's snippets; the
  panel can hold a context menu, so a test can see where its overlay portals.
-->
<script lang="ts">
  import type { NavigationMenuItem } from "@bevelo/core";
  import { ContextMenu, NavigationMenu } from "../src/index";

  let {
    items,
    openId,
    container,
    overlay = false,
  }: {
    items: readonly NavigationMenuItem[];
    openId?: string | undefined;
    container?: HTMLElement | undefined;
    overlay?: boolean;
  } = $props();
</script>

<NavigationMenu {items} {openId} {container}>
  {#snippet item({ item, open })}<strong data-open={String(open)}>{item.label}</strong>{/snippet}
  {#snippet panel({ item })}
    {#if overlay}
      <ContextMenu items={[{ id: "copy", label: "Copy" }]} defaultOpen />
    {:else}
      <a href={"/" + item.id} aria-current="page">Go to {item.id}</a>
    {/if}
  {/snippet}
</NavigationMenu>
