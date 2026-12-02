<script lang="ts">
  // The Svelte adapter for `Badge` on the headless path: the primitive owns the
  // variant and the dot; Svelte owns the elements.
  import { badgePrimitive } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  let {
    label = undefined, variant = undefined, size = undefined, dot = undefined,
    children = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(badgePrimitive, () => ({ label, variant, size, dot } as never), _uid);
  const root = $derived(handle.part("root"));
  const dotPart = $derived(handle.part("dot"));
  const state = $derived(handle.state as { label?: string });
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if dotPart}<svelte:element this={dotPart.tag} {...partProps(dotPart)}></svelte:element>{/if}{#if children}{@render (children as never)()}{:else}{state.label ?? ""}{/if}</svelte:element>
{/if}
