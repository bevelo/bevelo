<script lang="ts">
  // The Svelte adapter for `Label` on the headless path: the primitive owns the
  // association and the required marker; Svelte owns the elements.
  import { labelPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  let {
    label = undefined, for: htmlFor = undefined, required = undefined,
    disabled = undefined, children = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(labelPrimitive, () => ({
    label, for: htmlFor, required, disabled,
  } as never), _uid);
  const root = $derived(handle.part("root"));
  const marker = $derived(handle.part("marker"));
  const state = $derived(handle.state as { text?: string; marker?: string });
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if children}{@render (children as never)()}{:else}{state.text ?? ""}{/if}{#if marker}<svelte:element this={marker.tag} {...partProps(marker)}>{state.marker ?? "*"}</svelte:element>{/if}</svelte:element>
{/if}
