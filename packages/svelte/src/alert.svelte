<script lang="ts">
  // The Svelte adapter for `Alert` on the headless path: the primitive owns the
  // role, live region, dismissal, and attributes; Svelte owns the elements.
  import { alertPrimitive, isDescriptionList } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  function present(value: unknown): boolean {
    if (Array.isArray(value)) return value.length > 0;
    return value !== undefined && value !== null && value !== false && value !== "";
  }

  let {
    variant = undefined,
    title = undefined,
    description = undefined,
    leading = undefined,
    dismissible = false,
    closeLabel = "Dismiss",
    onDismiss = undefined,
    ondismiss = undefined,
    children = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    alertPrimitive,
    () => {
      const options: Record<string, unknown> = {
        dismissible: dismissible === true,
        closeLabel: (closeLabel as string | undefined) ?? "Dismiss",
      };
      if (variant !== undefined) options["variant"] = variant;
      if (title !== undefined) options["title"] = title;
      if (description !== undefined) options["description"] = description;
      if (present(leading)) options["leading"] = [leading];
      const dismissHandler = onDismiss ?? ondismiss;
      if (dismissHandler !== undefined) options["onDismiss"] = dismissHandler;
      return options as never;
    },
    _uid,
  );

  const defaults = alertPrimitive.defaults;
  const headingText = $derived((title as string | undefined) ?? defaults.title ?? "");
  const sentenceText = $derived((description as string | undefined) ?? defaults.description ?? "");
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);
  const leadingSnippet = $derived(typeof leading === "function" ? (leading as Snippet) : undefined);
  const leadingList = $derived(isDescriptionList(leading) ? (leading as readonly Child[]) : undefined);

  const root = $derived(handle.part("root"));
  const iconPart = $derived(handle.part("icon"));
  const titlePart = $derived(handle.part("title"));
  const descriptionPart = $derived(handle.part("description"));
  const contentPart = $derived(handle.part("content"));
  const closePart = $derived(handle.part("close"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if present(leading) && iconPart}
      <svelte:element this={iconPart.tag} {...partProps(iconPart)}>
        {#if leadingSnippet}{@render leadingSnippet()}{:else if leadingList}{#each leadingList as child}<Describe node={child} />{/each}{:else}{leading}{/if}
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
        {#if snippet}{@render snippet()}{/if}
      </svelte:element>
    {/if}
    {#if dismissible === true && closePart}
      <svelte:element this={closePart.tag} {...partProps(closePart)}><span aria-hidden="true">×</span></svelte:element>
    {/if}
  </svelte:element>
{/if}
