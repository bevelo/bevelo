<script lang="ts">
  // The Svelte adapter for `Separator` on the headless path: the primitive owns
  // the role, orientation and name; Svelte owns the one element.
  import { separatorPrimitive } from "@ui-kit/core";
  import { usePrimitive, partProps } from "./headless.svelte";

  let {
    orientation = undefined,
    decorative = undefined,
    label = undefined,
    ...rest
  }: {
    orientation?: string;
    decorative?: boolean;
    label?: string;
    [key: string]: unknown;
  } = $props();

  const handle = usePrimitive(separatorPrimitive, () => ({ orientation, decorative, label }));
  const root = $derived(handle.part("root"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}></svelte:element>
{/if}
