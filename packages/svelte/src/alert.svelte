<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveAlertOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Alert`. */
  export interface AlertProps
    extends PrimitiveProps<
      PrimitiveAlertOptions,
      {
        /** The leading icon: text, a snippet or a description list. */
        leading?: string | Snippet | readonly Child[] | undefined;
        /** The close button's visible mark; `closeLabel` names it. */
        closeIcon?: string | Snippet | undefined;
        /** Content inside the content part. */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Alert` on the headless path: the primitive owns the
  // role, live region, dismissal, and attributes; Svelte owns the elements.
  import { alertPrimitive, isDescriptionList } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { leading, closeIcon = "×", children, ...rest }: AlertProps = $props();

  const hasLeading = $derived(
    Array.isArray(leading) ? leading.length > 0 : leading !== undefined && leading !== "",
  );

  const split = $derived(splitOptions(alertPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(
    alertPrimitive,
    () => ({ ...split.options, leading: hasLeading ? [leading] : undefined }),
    _uid,
  );

  const headingText = $derived(split.options.title ?? "");
  const sentenceText = $derived(split.options.description ?? "");
  const leadingList = $derived(isDescriptionList(leading) ? leading : undefined);

  const root = $derived(handle.part("root"));
  const iconPart = $derived(handle.part("icon"));
  const titlePart = $derived(handle.part("title"));
  const descriptionPart = $derived(handle.part("description"));
  const contentPart = $derived(handle.part("content"));
  const closePart = $derived(handle.part("close"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if hasLeading && iconPart}
      <svelte:element this={iconPart.tag} {...partProps(iconPart)}>
        {#if typeof leading === "function"}{@render leading()}{:else if leadingList}{#each leadingList as child}<Describe node={child} />{/each}{:else}{leading}{/if}
      </svelte:element>
    {/if}
    {#if headingText !== "" && titlePart}
      <svelte:element this={titlePart.tag} {...partProps(titlePart)}>{headingText}</svelte:element>
    {/if}
    {#if sentenceText !== "" && descriptionPart}
      <svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{sentenceText}</svelte:element>
    {/if}
    {#if contentPart}
      <svelte:element this={contentPart.tag} {...partProps(contentPart)}>
        {#if children}{@render children()}{/if}
      </svelte:element>
    {/if}
    {#if split.options.dismissible === true && closePart}
      <svelte:element this={closePart.tag} {...partProps(closePart)}><span aria-hidden="true">{#if typeof closeIcon === "function"}{@render closeIcon()}{:else}{closeIcon}{/if}</span></svelte:element>
    {/if}
  </svelte:element>
{/if}
