<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveDirectionOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Direction`. */
  export interface DirectionProps
    extends PrimitiveProps<
      PrimitiveDirectionOptions,
      {
        /** The content that inherits the direction. */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Direction` on the headless path: writes `dir` onto
  // its element so descendants and portalled panels read it via DOM inheritance.
  import { directionPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { children, ...rest }: DirectionProps = $props();

  const split = $derived(splitOptions(directionPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(directionPrimitive, () => split.options, _uid);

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
