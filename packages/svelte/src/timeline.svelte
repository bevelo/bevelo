<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveTimelineOptions, TimelineItem, TimelineStatus } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Timeline`. */
  export interface TimelineProps
    extends PrimitiveProps<
      PrimitiveTimelineOptions,
      {
        /** Renders an event's title content; the item's title when left out. */
        item?: Snippet<[TimelineItem, number]> | undefined;
        /** The word shown for each status; the status name when left out. */
        statusLabels?: Partial<Record<TimelineStatus, string>> | undefined;
      },
      HTMLOListElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Timeline` on the headless path: the primitive owns
  // the order and the status hooks; Svelte owns the rows.
  import { timelinePrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const NO_ITEMS: readonly TimelineItem[] = [];

  let { item, statusLabels, ...rest }: TimelineProps = $props();

  const split = $derived(splitOptions(timelinePrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(timelinePrimitive, () => split.options, _uid);

  function statusWord(status: TimelineStatus | undefined): string {
    const resolved = status ?? "pending";
    return statusLabels?.[resolved] ?? resolved;
  }

  const root = $derived(handle.part("root"));
  const rows = $derived(split.options.items ?? NO_ITEMS);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#each rows as entry, index (entry.id)}
      {@const address = { index }}
      {@const itemPart = handle.part("item", address)}
      {@const icon = handle.part("icon", address)}
      {@const connector = handle.part("connector", address)}
      {@const title = handle.part("title", address)}
      {@const status = handle.part("status", address)}
      {@const description = handle.part("description", address)}
      {@const time = handle.part("time", address)}
      {#if itemPart}<svelte:element this={itemPart.tag} {...partProps(itemPart)}>{#if icon}<svelte:element this={icon.tag} {...partProps(icon)}>{#if entry.icon}{#each entry.icon as child}<Describe node={child} />{/each}{/if}</svelte:element>{/if}{#if connector}<svelte:element this={connector.tag} {...partProps(connector)}></svelte:element>{/if}{#if title}<svelte:element this={title.tag} {...partProps(title)}>{#if item}{@render item(entry, index)}{:else}{entry.title}{/if}</svelte:element>{/if}{#if status}<svelte:element this={status.tag} {...partProps(status)}>{statusWord(entry.status)}</svelte:element>{/if}{#if description}<svelte:element this={description.tag} {...partProps(description)}>{entry.description ?? ""}</svelte:element>{/if}{#if time}<svelte:element this={time.tag} {...partProps(time)}>{entry.time ?? ""}</svelte:element>{/if}</svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
