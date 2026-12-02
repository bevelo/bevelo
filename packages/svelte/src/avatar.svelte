<script lang="ts">
  // The Svelte adapter for `Avatar` on the headless path: the primitive owns
  // the loading machine and the initials derivation; Svelte owns the elements.
  import { avatarPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  let {
    src = undefined, alt = undefined, name = undefined, size = undefined,
    status = undefined, loading = undefined, onstatuschange = undefined,
    onStatusChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(avatarPrimitive, () => ({
    src, alt, name, size, status, loading,
    onStatusChange: onStatusChange ?? onstatuschange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const image = $derived(handle.part("image"));
  const fallback = $derived(handle.part("initials"));
  const initials = $derived((handle.api as { initials?: string }).initials ?? "");
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if image}<svelte:element this={image.tag} {...partProps(image)}></svelte:element>{/if}{#if fallback}<svelte:element this={fallback.tag} {...partProps(fallback)}>{initials}</svelte:element>{/if}</svelte:element>
{/if}
