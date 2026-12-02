<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveErrorStateOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `ErrorState`. */
  export interface ErrorStateProps
    extends PrimitiveProps<
      PrimitiveErrorStateOptions,
      {
        /** The icon: text, a snippet or a description list. */
        icon?: string | Snippet | readonly Child[] | undefined;
        /** Host actions after the retry button: text, a snippet or a description list. */
        action?: string | Snippet | readonly Child[] | undefined;
        /** Content between the title and the description. */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `ErrorState` on the headless path: renders the
  // assertive alert live region, retry button, and host actions.
  import { errorStatePrimitive, isDescriptionList } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  function present(value: string | Snippet | readonly Child[] | undefined): boolean {
    return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== "";
  }

  let { icon, action, children, ...rest }: ErrorStateProps = $props();

  const split = $derived(splitOptions(errorStatePrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(
    errorStatePrimitive,
    () => ({
      ...split.options,
      icon: present(icon) ? [icon] : undefined,
      action: present(action) ? [action] : undefined,
    }),
    _uid,
  );

  const defaults = errorStatePrimitive.defaults;
  const headingText = $derived(split.options.title ?? defaults.title ?? "");
  const sentenceText = $derived(split.options.description ?? "");
  const retryText = $derived(split.options.retryLabel ?? defaults.retryLabel ?? "");
  const showRetry = $derived(split.options.onRetry !== undefined);
  const showAction = $derived(showRetry || present(action));

  const root = $derived(handle.part("root"));
  const iconPart = $derived(handle.part("icon"));
  const titlePart = $derived(handle.part("title"));
  const contentPart = $derived(handle.part("content"));
  const descriptionPart = $derived(handle.part("description"));
  const retryPart = $derived(handle.part("retry"));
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
    {#if showAction && actionPart}
      <svelte:element this={actionPart.tag} {...partProps(actionPart)}>
        {#if showRetry && retryPart}
          <svelte:element this={retryPart.tag} {...partProps(retryPart)}>{retryText}</svelte:element>
        {/if}
        {#if present(action)}{@render region(action)}{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
