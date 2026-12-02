<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveCardOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Card`. */
  export interface CardProps
    extends PrimitiveProps<
      PrimitiveCardOptions,
      {
        /** The header action: text, a snippet or a description list. */
        action?: string | Snippet | readonly Child[] | undefined;
        /** The footer: text, a snippet or a description list. */
        footer?: string | Snippet | readonly Child[] | undefined;
        /** The card body. */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Card` on the headless path: renders the titled
  // card surface, header, actions, body content, and footer.
  import { cardPrimitive, isDescriptionList } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { action, footer, children, ...rest }: CardProps = $props();

  const split = $derived(splitOptions(cardPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(cardPrimitive, () => ({ ...split.options, action, footer }), _uid);

  const root = $derived(handle.part("root"));
  const header = $derived(handle.part("header"));
  const titlePart = $derived(handle.part("title"));
  const descriptionPart = $derived(handle.part("description"));
  const actionPart = $derived(handle.part("action"));
  const contentPart = $derived(handle.part("content"));
  const footerPart = $derived(handle.part("footer"));
</script>

{#snippet region(value: string | Snippet | readonly Child[] | undefined)}
  {#if typeof value === "function"}{@render value()}{:else if isDescriptionList(value)}{#each value as child}<Describe node={child} />{/each}{:else if value !== undefined}{value}{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if header}
      <svelte:element this={header.tag} {...partProps(header)}>
        {#if titlePart}<svelte:element this={titlePart.tag} {...partProps(titlePart)}>{split.options.title ?? ""}</svelte:element>{/if}
        {#if descriptionPart}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{split.options.description ?? ""}</svelte:element>{/if}
        {#if actionPart}
          <svelte:element this={actionPart.tag} {...partProps(actionPart)}>{@render region(action)}</svelte:element>
        {/if}
      </svelte:element>
    {/if}
    {#if contentPart}
      <svelte:element this={contentPart.tag} {...partProps(contentPart)}>
        <div data-slot="content">{#if children}{@render children()}{/if}</div>
      </svelte:element>
    {/if}
    {#if footerPart}
      <svelte:element this={footerPart.tag} {...partProps(footerPart)}>{@render region(footer)}</svelte:element>
    {/if}
  </svelte:element>
{/if}
