<script lang="ts">
  // The Svelte adapter for `Direction` on the headless path: writes `dir` onto
  // its element so descendants and portalled panels read it via DOM inheritance.
  import { directionPrimitive } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  let {
    direction = undefined,
    children = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    directionPrimitive,
    () => (direction === undefined ? {} : { direction }) as never,
    _uid,
  );

  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);
  const root = $derived(handle.part("root"));
  const contentPart = $derived(handle.part("content"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if contentPart}
      <svelte:element this={contentPart.tag} {...partProps(contentPart)}>
        {#if snippet}{@render snippet()}{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
