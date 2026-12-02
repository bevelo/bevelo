<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveEmptyStateOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `EmptyState`. */
  export interface EmptyStateProps
    extends PrimitiveProps<
      PrimitiveEmptyStateOptions,
      {
        /** The icon: text, a snippet or a description list. */
        icon?: string | Snippet | readonly Child[] | undefined;
        /** The action region: text, a snippet or a description list. */
        action?: string | Snippet | readonly Child[] | undefined;
        /** Content between the title and the description. */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `EmptyState` on the headless path: renders icon,
  // title, host content, description, and action regions in reading order.
  import { emptyStatePrimitive, isDescriptionList } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  function present(value: string | Snippet | readonly Child[] | undefined): boolean {
    return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== "";
  }

  let { icon, action, children, ...rest }: EmptyStateProps = $props();

  const split = $derived(splitOptions(emptyStatePrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(
    emptyStatePrimitive,
    () => ({
      ...split.options,
      icon: present(icon) ? [icon] : undefined,
      action: present(action) ? [action] : undefined,
    }),
    _uid,
  );

  const headingText = $derived(split.options.title ?? emptyStatePrimitive.defaults.title ?? "");
  const sentenceText = $derived(split.options.description ?? "");

  const root = $derived(handle.part("root"));
  const iconPart = $derived(handle.part("icon"));
  const titlePart = $derived(handle.part("title"));
  const contentPart = $derived(handle.part("content"));
  const descriptionPart = $derived(handle.part("description"));
  const actionPart = $derived(handle.part("action"));
</script>

{#snippet region(value: string | Snippet | readonly Child[] | undefined)}
  {#if typeof value === "function"}{@render value()}{:else if isDescriptionList(value)}{#each value as child}<Describe node={child} />{/each}{:else}{value}{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if present(icon) && iconPart}
      <svelte:element this={iconPart.tag} {...partProps(iconPart)}>{@render region(icon)}</svelte:element>
    {/if}
    {#if headingText !== "" && titlePart}
      <svelte:element this={titlePart.tag} {...partProps(titlePart)}>{headingText}</svelte:element>
    {/if}
    {#if contentPart}
      <svelte:element this={contentPart.tag} {...partProps(contentPart)}>
        {#if children}{@render children()}{/if}
      </svelte:element>
    {/if}
    {#if sentenceText !== "" && descriptionPart}
      <svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{sentenceText}</svelte:element>
    {/if}
    {#if present(action) && actionPart}
      <svelte:element this={actionPart.tag} {...partProps(actionPart)}>{@render region(action)}</svelte:element>
    {/if}
  </svelte:element>
{/if}
