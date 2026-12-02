<script lang="ts">
  // The Svelte adapter for `Image` on the headless path: renders frame, `<img>`,
  // and fallback managed by `imagePrimitive`.
  import { imagePrimitive, isDescriptionList } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  function present(value: unknown): boolean {
    if (Array.isArray(value)) return value.length > 0;
    return value !== undefined && value !== null && value !== false && value !== "";
  }

  let {
    src = undefined,
    alt = undefined,
    width = undefined,
    height = undefined,
    fit = undefined,
    loading = undefined,
    srcset = undefined,
    sizes = undefined,
    status = undefined,
    onStatusChange = undefined,
    onstatuschange = undefined,
    fallback = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    imagePrimitive,
    () => {
      const options: Record<string, unknown> = {};
      if (src !== undefined) options["src"] = src;
      if (alt !== undefined) options["alt"] = alt;
      if (width !== undefined) options["width"] = width;
      if (height !== undefined) options["height"] = height;
      if (fit !== undefined) options["fit"] = fit;
      if (loading !== undefined) options["loading"] = loading;
      if (srcset !== undefined) options["srcset"] = srcset;
      if (sizes !== undefined) options["sizes"] = sizes;
      if (status !== undefined) options["status"] = status;
      const statusHandler = onStatusChange ?? onstatuschange;
      if (statusHandler !== undefined) options["onStatusChange"] = statusHandler;
      return options as never;
    },
    _uid,
  );

  const defaults = imagePrimitive.defaults;
  const altText = $derived((alt as string | undefined) ?? defaults.alt ?? "");
  const fallbackSnippet = $derived(typeof fallback === "function" ? (fallback as Snippet) : undefined);
  const fallbackList = $derived(isDescriptionList(fallback) ? (fallback as readonly Child[]) : undefined);
  const fallbackText = $derived(
    present(fallback) ? (typeof fallback === "string" || typeof fallback === "number" ? String(fallback) : undefined) : altText === "" ? undefined : altText,
  );

  const root = $derived(handle.part("root"));
  const picture = $derived(handle.part("image"));
  const fallbackPart = $derived(handle.part("fallback"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if picture}<svelte:element this={picture.tag} {...partProps(picture)}></svelte:element>{/if}
    {#if fallbackPart}
      <svelte:element this={fallbackPart.tag} {...partProps(fallbackPart)}>
        {#if fallbackSnippet}{@render fallbackSnippet()}{:else if fallbackList}{#each fallbackList as child}<Describe node={child} />{/each}{:else if fallbackText !== undefined}{fallbackText}{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
