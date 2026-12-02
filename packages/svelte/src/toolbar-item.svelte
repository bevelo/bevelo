<script module lang="ts">
  // Internal: not exported from any public subpath.
  import type { Snippet } from "svelte";
  import type { PrimitivePart, ToolbarButtonItem, ToolbarItem, ToolbarLinkItem } from "@bevelo/core";

  /** Props for the internal `ToolbarItemNode`. */
  export interface ToolbarItemNodeProps {
    /** The entry this node renders. */
    item: ToolbarItem;
    /** Looks up the toolbar's part for an entry kind and value. */
    partOf: (name: string, scope: string) => PrimitivePart | undefined;
    /** Renders a button's or link's label, after its icon. */
    label?: Snippet<[ToolbarButtonItem | ToolbarLinkItem]> | undefined;
  }
</script>

<script lang="ts">
  // One toolbar item, recursive through groups: a group's children are more
  // toolbar items, rendered by this same component.
  import ToolbarItemNode from "./toolbar-item.svelte";
  import Describe from "./describe.svelte";
  import { partProps } from "./headless.svelte.js";

  let { item, partOf, label }: ToolbarItemNodeProps = $props();

  const part = $derived(partOf(item.kind ?? "button", item.value));
</script>

{#if part}
  <svelte:element this={part.tag} {...partProps(part)}>{#if item.kind === "group"}{#each item.items as child (child.value)}<ToolbarItemNode item={child} {partOf} {label} />{/each}{:else if item.kind === undefined || item.kind === "button" || item.kind === "link"}{#each item.icon ?? [] as child}<Describe node={child} />{/each}{#if label}{@render label(item)}{:else}{item.label}{/if}{/if}</svelte:element>
{/if}
