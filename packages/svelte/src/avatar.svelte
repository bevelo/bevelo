<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveAvatarOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Avatar`. */
  export interface AvatarProps
    extends PrimitiveProps<
      PrimitiveAvatarOptions,
      {
        /** Replaces the initials while there is no picture, for a two-line fallback or an icon. */
        fallback?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Avatar` on the headless path: the primitive owns
  // the loading machine and the initials derivation; Svelte owns the elements.
  import { avatarPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { fallback: fallbackContent, ...rest }: AvatarProps = $props();

  const split = $derived(splitOptions(avatarPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(avatarPrimitive, () => split.options, _uid);

  const root = $derived(handle.part("root"));
  const image = $derived(handle.part("image"));
  const fallback = $derived(handle.part("initials"));
  const initials = $derived(handle.api.initials);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if image}<svelte:element this={image.tag} {...partProps(image)}></svelte:element>{/if}{#if fallback}<svelte:element this={fallback.tag} {...partProps(fallback)}>{#if fallbackContent}{@render fallbackContent()}{:else}{initials}{/if}</svelte:element>{/if}</svelte:element>
{/if}
