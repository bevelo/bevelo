<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { BreadcrumbItem, PrimitiveBreadcrumbOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One visible crumb, as the `item` snippet receives it. */
  export interface BreadcrumbItemState {
    readonly item: BreadcrumbItem;
    /** The crumb's index in `items`. */
    readonly index: number;
    /** True for the last crumb, the current page. */
    readonly current: boolean;
  }

  /** Props for `Breadcrumb`. */
  export interface BreadcrumbProps
    extends PrimitiveProps<
      PrimitiveBreadcrumbOptions,
      {
        /** Renders a crumb's content inside its link, text or page part; the label when left out. */
        item?: Snippet<[BreadcrumbItemState]> | undefined;
        /** The collapsed-gap marker's content. */
        ellipsis?: string | Snippet | undefined;
      },
      HTMLElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Breadcrumb` on the headless path: renders the trail
  // derived by `breadcrumbPrimitive`.
  import { breadcrumbPrimitive } from "@bevelo/core";
  import type { BreadcrumbEntry } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  const EMPTY_ENTRIES: readonly BreadcrumbEntry[] = [];

  let { item, ellipsis = "…", ...rest }: BreadcrumbProps = $props();

  const split = $derived(splitOptions(breadcrumbPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(breadcrumbPrimitive, () => split.options, _uid);

  const state = $derived(
    handle.state as {
      entries?: readonly BreadcrumbEntry[];
      lastIndex?: number;
      separator?: string;
    },
  );
  const entries = $derived(state.entries ?? EMPTY_ENTRIES);
  const lastIndex = $derived(state.lastIndex ?? -1);
  const separatorText = $derived(state.separator ?? "");
  const root = $derived(handle.part("root"));
  const list = $derived(handle.part("list"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if list}
      <svelte:element this={list.tag} {...partProps(list)}>
        {#each entries as entry, position (position)}
          {#if entry.kind === "gap"}
            {@const ellipsisPart = handle.part("ellipsis", { index: position })}
            {#if ellipsisPart}
              <svelte:element this={ellipsisPart.tag} {...partProps(ellipsisPart)}>{#if typeof ellipsis === "function"}{@render ellipsis()}{:else}{ellipsis}{/if}</svelte:element>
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
                  <svelte:element this={contentPart.tag} {...partProps(contentPart)}>{#if item}{@render item({ item: entry.item, index: entry.index, current })}{:else}{entry.item.label}{/if}</svelte:element>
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
