<script lang="ts">
  // One toolbar item, recursive through groups: a group's children are more
  // toolbar items, rendered by this same component. The roving action binds
  // the activatable kinds into the focus registry.
  import ToolbarItemNode from "./toolbar-item.svelte";
  import Describe from "./describe.svelte";
  import { partProps } from "./headless.svelte";
  import type { Roving } from "./roving.svelte";
  import type { Child } from "@ui-kit/core";

  let {
    item,
    partOf,
    roving,
  }: {
    item: {
      value: string;
      kind?: string;
      label?: string;
      icon?: readonly Child[];
      items?: readonly never[];
    };
    partOf: (name: string, scope: string) => { tag: string; attrs: Record<string, unknown>; on: Record<string, unknown> } | undefined;
    roving: Roving;
  } = $props();

  const kind = $derived(item.kind ?? "button");
  const part = $derived(partOf(kind, item.value));
  const rovingItem = $derived(kind === "button" || kind === "link" || kind === "input");
  const content = $derived([...(item.icon ?? []), item.label ?? ""] as Child[]);
</script>

{#if part}
  {#if rovingItem}
    <svelte:element this={part.tag} use:roving.use={item.value} {...partProps(part as never)}>{#if item.kind === "group"}{#each item.items ?? [] as child (child.value)}<ToolbarItemNode item={child} {partOf} {roving} />{/each}{:else if item.kind !== "separator" && item.kind !== "input"}{#each content as child}<Describe node={child} />{/each}{/if}</svelte:element>
  {:else}
    <svelte:element this={part.tag} {...partProps(part as never)}>{#if item.kind === "group"}{#each item.items ?? [] as child (child.value)}<ToolbarItemNode item={child} {partOf} {roving} />{/each}{:else if item.kind !== "separator" && item.kind !== "input"}{#each content as child}<Describe node={child} />{/each}{/if}</svelte:element>
  {/if}
{/if}
