<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveImageOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Image`. */
  export interface ImageProps
    extends PrimitiveProps<
      PrimitiveImageOptions,
      {
        /** What shows when the picture fails: text, a snippet or a description list; the alt text when left out. */
        fallback?: string | Snippet | readonly Child[] | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Image` on the headless path: renders frame, `<img>`,
  // and fallback managed by `imagePrimitive`.
  import { imagePrimitive, isDescriptionList } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { fallback, ...rest }: ImageProps = $props();

  const split = $derived(splitOptions(imagePrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(imagePrimitive, () => split.options, _uid);

  const altText = $derived(split.options.alt ?? imagePrimitive.defaults.alt ?? "");
  const hasFallback = $derived(
    Array.isArray(fallback) ? fallback.length > 0 : fallback !== undefined && fallback !== "",
  );

  const root = $derived(handle.part("root"));
  const picture = $derived(handle.part("image"));
  const fallbackPart = $derived(handle.part("fallback"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if picture}<svelte:element this={picture.tag} {...partProps(picture)}></svelte:element>{/if}
    {#if fallbackPart}
      <svelte:element this={fallbackPart.tag} {...partProps(fallbackPart)}>
        {#if !hasFallback}{altText}{:else if typeof fallback === "function"}{@render fallback()}{:else if isDescriptionList(fallback)}{#each fallback as child}<Describe node={child} />{/each}{:else}{fallback}{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
