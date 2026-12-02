<script lang="ts">
  // The Svelte adapter for `Card` on the headless path: renders the titled
  // card surface, header, actions, body content, and footer.
  import { cardPrimitive, isDescriptionList } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    title = undefined,
    description = undefined,
    size = undefined,
    action = undefined,
    footer = undefined,
    children = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    cardPrimitive,
    () => {
      const options: Record<string, unknown> = {};
      if (title !== undefined) options["title"] = title;
      if (description !== undefined) options["description"] = description;
      if (size !== undefined) options["size"] = size;
      if (action !== undefined) options["action"] = action;
      if (footer !== undefined) options["footer"] = footer;
      return options as never;
    },
    _uid,
  );

  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);
  const actionSnippet = $derived(typeof action === "function" ? (action as Snippet) : undefined);
  const actionList = $derived(isDescriptionList(action) ? (action as readonly Child[]) : undefined);
  const footerSnippet = $derived(typeof footer === "function" ? (footer as Snippet) : undefined);
  const footerList = $derived(isDescriptionList(footer) ? (footer as readonly Child[]) : undefined);

  const root = $derived(handle.part("root"));
  const header = $derived(handle.part("header"));
  const titlePart = $derived(handle.part("title"));
  const descriptionPart = $derived(handle.part("description"));
  const actionPart = $derived(handle.part("action"));
  const contentPart = $derived(handle.part("content"));
  const footerPart = $derived(handle.part("footer"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if header}
      <svelte:element this={header.tag} {...partProps(header)}>
        {#if titlePart}<svelte:element this={titlePart.tag} {...partProps(titlePart)}>{title ?? ""}</svelte:element>{/if}
        {#if descriptionPart}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{description ?? ""}</svelte:element>{/if}
        {#if actionPart}
          <svelte:element this={actionPart.tag} {...partProps(actionPart)}>
            {#if actionSnippet}{@render actionSnippet()}{:else if actionList}{#each actionList as child}<Describe node={child} />{/each}{:else if action !== undefined}{action}{/if}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
    {#if contentPart}
      <svelte:element this={contentPart.tag} {...partProps(contentPart)}>
        <div data-slot="content">{#if snippet}{@render snippet()}{/if}</div>
      </svelte:element>
    {/if}
    {#if footerPart}
      <svelte:element this={footerPart.tag} {...partProps(footerPart)}>
        {#if footerSnippet}{@render footerSnippet()}{:else if footerList}{#each footerList as child}<Describe node={child} />{/each}{:else if footer !== undefined}{footer}{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
