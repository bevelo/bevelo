<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveAspectRatioOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `AspectRatio`. */
  export interface AspectRatioProps
    extends PrimitiveProps<
      PrimitiveAspectRatioOptions,
      {
        /** The framed content. */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `AspectRatio` on the headless path: the primitive owns
  // the frame's attributes and `aspect-ratio` declaration; Svelte owns the DOM.
  import { aspectRatioPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { children, ...rest }: AspectRatioProps = $props();

  const split = $derived(splitOptions(aspectRatioPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(aspectRatioPrimitive, () => split.options, _uid);

  const root = $derived(handle.part("root"));
  const contentPart = $derived(handle.part("content"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if contentPart}
      <svelte:element this={contentPart.tag} {...partProps(contentPart)}>
        {#if children}{@render children()}{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
