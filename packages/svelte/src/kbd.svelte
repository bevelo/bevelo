<script lang="ts">
  // The Svelte adapter for `Kbd` on the headless path: the primitive owns the
  // chord split; Svelte owns the elements — key, separator, key, in order.
  import { kbdPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  let {
    label = undefined, keys = undefined, separator = undefined, size = undefined,
    children = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(kbdPrimitive, () => ({ label, keys, separator, size } as never), _uid);
  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as {
    label?: string;
    keys?: readonly string[];
    separator?: string;
  });
  const chordKeys = $derived(state.keys ?? []);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if children}{@render (children as never)()}{:else if chordKeys.length === 0}{state.label ?? ""}{:else}{#each chordKeys as key, index (index)}{#if index > 0}{@const sep = handle.part("separator", { index })}{#if sep}<svelte:element this={sep.tag} {...partProps(sep)}>{state.separator ?? "+"}</svelte:element>{/if}{/if}{@const keyPart = handle.part("key", { index })}{#if keyPart}<svelte:element this={keyPart.tag} {...partProps(keyPart)}>{key}</svelte:element>{/if}{/each}{/if}</svelte:element>
{/if}
