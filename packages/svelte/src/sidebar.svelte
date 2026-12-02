<script lang="ts">
  // The Svelte adapter for `Sidebar` on the headless path: renders the aside
  // landmark, `<nav>`, content slot, and optional description list.
  import { isDescriptionList } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { sidebarPrimitive } from "@bevelo/core/primitives/sidebar";
  import type { Snippet } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    open = undefined,
    defaultOpen = true,
    onOpenChange = undefined,
    onopenchange = undefined,
    label = "Navigation",
    side = "left",
    collapsible = "offcanvas",
    children = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    sidebarPrimitive as never,
    () => {
      const options: Record<string, unknown> = {
        defaultOpen: defaultOpen ?? true,
        label: label ?? "Navigation",
        side: side ?? "left",
        collapsible: collapsible ?? "offcanvas",
      };
      if (open !== undefined) options["open"] = open;
      const openChange = onOpenChange ?? onopenchange;
      if (openChange !== undefined) options["onOpenChange"] = openChange;
      return options;
    },
    _uid,
  );

  const descriptions = $derived(isDescriptionList(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);

  const root = $derived(handle.part("root"));
  const nav = $derived(handle.part("nav"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if nav}
      <svelte:element this={nav.tag} {...partProps(nav)}>
        <div data-slot="content">{#if snippet}{@render snippet()}{/if}</div>
        {#if descriptions}{#each descriptions as child}<Describe node={child} />{/each}{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
