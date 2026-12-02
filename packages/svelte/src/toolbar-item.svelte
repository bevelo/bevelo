<script lang="ts">
  // One toolbar item, recursive through groups: a group's children are more
  // toolbar items, rendered by this same component.
  import ToolbarItemNode from "./toolbar-item.svelte";
  import Describe from "./describe.svelte";
  import { partProps } from "./headless.svelte.js";
  import type { Child } from "@bevelo/core";

  let {
    item,
    partOf,
  }: {
    item: {
      value: string;
      kind?: string;
      label?: string;
      icon?: readonly Child[];
      items?: readonly never[];
    };
    partOf: (name: string, scope: string) => { tag: string; attrs: Record<string, unknown>; on: Record<string, unknown> } | undefined;
  } = $props();

  const kind = $derived(item.kind ?? "button");
  const part = $derived(partOf(kind, item.value));
  const content = $derived([...(item.icon ?? []), item.label ?? ""] as Child[]);
</script>

{#if part}
  <svelte:element this={part.tag} {...partProps(part as never)}>{#if item.kind === "group"}{#each item.items ?? [] as child (child.value)}<ToolbarItemNode item={child} {partOf} />{/each}{:else if item.kind !== "separator" && item.kind !== "input"}{#each content as child}<Describe node={child} />{/each}{/if}</svelte:element>
{/if}
