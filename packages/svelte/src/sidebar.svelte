<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child } from "@bevelo/core";
  import type { PrimitiveSidebarOptions } from "@bevelo/core/primitives/sidebar";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Sidebar`. `open` is bindable. */
  export interface SidebarProps
    extends PrimitiveProps<
      PrimitiveSidebarOptions,
      {
        /** The navigation's content: a snippet or a description list. */
        children?: Snippet | readonly Child[] | undefined;
      },
      HTMLElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Sidebar` on the headless path: renders the aside
  // landmark, `<nav>`, content slot, and optional description list.
  import { isDescriptionList } from "@bevelo/core";
  import { sidebarPrimitive } from "@bevelo/core/primitives/sidebar";
  import type { PrimitiveSidebarApi } from "@bevelo/core/primitives/sidebar";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { open = $bindable(), children, ...rest }: SidebarProps = $props();

  const split = $derived(splitOptions(sidebarPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(sidebarPrimitive, () => {
    const report = split.options.onOpenChange;
    return {
      ...split.options,
      open,
      onOpenChange: (next: boolean) => {
        open = next;
        report?.(next);
      },
    };
  }, _uid);

  /** The shell's api (`open`, `close`, `toggle`, `isOpen`), for a toggle that lives outside it. */
  export function api(): PrimitiveSidebarApi {
    return handle.api as PrimitiveSidebarApi;
  }

  const descriptions = $derived(isDescriptionList(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? children : undefined);

  const root = $derived(handle.part("root"));
  const nav = $derived(handle.part("nav"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if nav}
      <svelte:element this={nav.tag} {...partProps(nav)}>
        <div data-slot="content">{#if snippet}{@render snippet()}{/if}</div>
        {#if descriptions}{#each descriptions as child}<Describe node={child} />{/each}{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
