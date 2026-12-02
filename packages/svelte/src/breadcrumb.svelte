<script lang="ts">
  // The Svelte adapter for `Breadcrumb` on the headless path: renders the trail
  // derived by `breadcrumbPrimitive`.
  import { breadcrumbPrimitive } from "@bevelo/core";
  import type { BreadcrumbEntry, BreadcrumbItem } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  const EMPTY_ENTRIES: readonly BreadcrumbEntry[] = [];

  let {
    items = undefined,
    maxItems = undefined,
    separator = undefined,
    label = undefined,
    onNavigate = undefined,
    onnavigate = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    breadcrumbPrimitive,
    () => {
      const options: Record<string, unknown> = {};
      if (items !== undefined) options["items"] = items;
      if (maxItems !== undefined) options["maxItems"] = maxItems;
      if (separator !== undefined) options["separator"] = separator;
      if (label !== undefined) options["label"] = label;
      const navigate = (onNavigate ?? onnavigate) as
        | ((item: BreadcrumbItem, event: Event) => void)
        | undefined;
      if (navigate !== undefined) {
        options["onNavigate"] = (item: BreadcrumbItem, event: unknown) =>
          navigate(item, event as Event);
      }
      return options as never;
    },
    _uid,
  );

  const state = $derived(
    handle.state as {
      entries?: readonly BreadcrumbEntry[];
      lastIndex?: number;
      separator?: string;
    },
  );
  const entries = $derived(state.entries ?? EMPTY_ENTRIES);
  const lastIndex = $derived(state.lastIndex ?? -1);
  const separatorText = $derived(state.separator ?? "/");
  const root = $derived(handle.part("root"));
  const list = $derived(handle.part("list"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if list}
      <svelte:element this={list.tag} {...partProps(list)}>
        {#each entries as entry, position (position)}
          {#if entry.kind === "gap"}
            {@const ellipsis = handle.part("ellipsis", { index: position })}
            {#if ellipsis}
              <svelte:element this={ellipsis.tag} {...partProps(ellipsis)}>…</svelte:element>
            {/if}
          {:else}
            {@const current = entry.index === lastIndex}
            {@const contentName = current ? "page" : entry.item.href === undefined ? "text" : "link"}
            {@const contentPart = handle.part(contentName, { index: position })}
            {@const separatorPart = handle.part("separator", { index: position })}
            {@const itemPart = handle.part("item", { index: position })}
            {#if itemPart}
              <svelte:element this={itemPart.tag} {...partProps(itemPart)}>
                {#if contentPart}
                  <svelte:element this={contentPart.tag} {...partProps(contentPart)}>{entry.item.label}</svelte:element>
                {/if}
                {#if separatorPart}
                  <svelte:element this={separatorPart.tag} {...partProps(separatorPart)}>{separatorText}</svelte:element>
                {/if}
              </svelte:element>
            {/if}
          {/if}
        {/each}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
