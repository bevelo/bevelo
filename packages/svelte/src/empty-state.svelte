<script lang="ts">
  // The Svelte adapter for `EmptyState` on the headless path: renders icon,
  // title, host content, description, and action regions in reading order.
  import { emptyStatePrimitive, isDescriptionList } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  function present(value: unknown): boolean {
    if (Array.isArray(value)) return value.length > 0;
    return value !== undefined && value !== null && value !== false && value !== "";
  }

  let {
    title = undefined,
    description = undefined,
    headingLevel = undefined,
    icon = undefined,
    action = undefined,
    children = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    emptyStatePrimitive,
    () => {
      const options: Record<string, unknown> = {};
      if (title !== undefined) options["title"] = title;
      if (description !== undefined) options["description"] = description;
      if (headingLevel !== undefined) options["headingLevel"] = headingLevel;
      if (present(icon)) options["icon"] = [icon];
      if (present(action)) options["action"] = [action];
      return options as never;
    },
    _uid,
  );

  const defaults = emptyStatePrimitive.defaults;
  const headingText = $derived((title as string | undefined) ?? defaults.title ?? "");
  const sentenceText = $derived((description as string | undefined) ?? defaults.description ?? "");
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);
  const iconSnippet = $derived(typeof icon === "function" ? (icon as Snippet) : undefined);
  const iconList = $derived(isDescriptionList(icon) ? (icon as readonly Child[]) : undefined);
  const actionSnippet = $derived(typeof action === "function" ? (action as Snippet) : undefined);
  const actionList = $derived(isDescriptionList(action) ? (action as readonly Child[]) : undefined);

  const root = $derived(handle.part("root"));
  const iconPart = $derived(handle.part("icon"));
  const titlePart = $derived(handle.part("title"));
  const contentPart = $derived(handle.part("content"));
  const descriptionPart = $derived(handle.part("description"));
  const actionPart = $derived(handle.part("action"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if present(icon) && iconPart}
      <svelte:element this={iconPart.tag} {...partProps(iconPart)}>
        {#if iconSnippet}{@render iconSnippet()}{:else if iconList}{#each iconList as child}<Describe node={child} />{/each}{:else}{icon}{/if}
      </svelte:element>
    {/if}
    {#if headingText !== "" && titlePart}
      <svelte:element this={titlePart.tag} {...partProps(titlePart)}>{headingText}</svelte:element>
    {/if}
    {#if contentPart}
      <svelte:element this={contentPart.tag} {...partProps(contentPart)}>
        {#if snippet}{@render snippet()}{/if}
      </svelte:element>
    {/if}
    {#if sentenceText !== "" && descriptionPart}
      <svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{sentenceText}</svelte:element>
    {/if}
    {#if present(action) && actionPart}
      <svelte:element this={actionPart.tag} {...partProps(actionPart)}>
        {#if actionSnippet}{@render actionSnippet()}{:else if actionList}{#each actionList as child}<Describe node={child} />{/each}{:else}{action}{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
