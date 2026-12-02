<script lang="ts">
  // The Svelte adapter for `AspectRatio` on the headless path: the primitive owns
  // the frame's attributes and `aspect-ratio` declaration; Svelte owns the DOM.
  import { aspectRatioPrimitive } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  let {
    ratio = undefined,
    children = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    aspectRatioPrimitive,
    () => (ratio === undefined ? {} : { ratio }) as never,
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
