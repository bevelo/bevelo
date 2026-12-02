<script lang="ts">
  // The Svelte adapter for `Timeline` on the headless path: the primitive owns
  // the order and the status words; Svelte owns the rows.
  import { timelinePrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  function statusWord(status: string | undefined): string {
    return status ?? "pending";
  }

  let {
    items = [], orientation = undefined, label = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(timelinePrimitive, () => ({
    items, orientation, label,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const rows = $derived(items as readonly {
    id: string;
    title: string;
    status?: string;
    description?: string;
    time?: string;
    icon?: readonly Child[];
  }[]);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#each rows as item, index (item.id)}
      {@const address = { index }}
      {@const itemPart = handle.part("item", address)}
      {@const icon = handle.part("icon", address)}
      {@const connector = handle.part("connector", address)}
      {@const title = handle.part("title", address)}
      {@const status = handle.part("status", address)}
      {@const description = handle.part("description", address)}
      {@const time = handle.part("time", address)}
      {#if itemPart}<svelte:element this={itemPart.tag} {...partProps(itemPart)}>{#if icon}<svelte:element this={icon.tag} {...partProps(icon)}>{#if item.icon}{#each item.icon as child}<Describe node={child} />{/each}{/if}</svelte:element>{/if}{#if connector}<svelte:element this={connector.tag} {...partProps(connector)}></svelte:element>{/if}{#if title}<svelte:element this={title.tag} {...partProps(title)}>{item.title}</svelte:element>{/if}{#if status}<svelte:element this={status.tag} {...partProps(status)}>{statusWord(item.status)}</svelte:element>{/if}{#if description}<svelte:element this={description.tag} {...partProps(description)}>{item.description ?? ""}</svelte:element>{/if}{#if time}<svelte:element this={time.tag} {...partProps(time)}>{item.time ?? ""}</svelte:element>{/if}</svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
