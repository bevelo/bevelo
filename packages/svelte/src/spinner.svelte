<script lang="ts">
  // The Svelte adapter for `Spinner` on the headless path: the primitive owns
  // the size and the label; Svelte owns the elements.
  import { spinnerPrimitive } from "@ui-kit/core";
  import { usePrimitive, partProps } from "./headless.svelte";

  let {
    size = undefined, label = undefined, decorative = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(spinnerPrimitive, () => ({ size, label, decorative } as never));
  const root = $derived(handle.part("root"));
  const ring = $derived(handle.part("ring"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if ring}<svelte:element this={ring.tag} {...partProps(ring)}></svelte:element>{/if}</svelte:element>
{/if}
