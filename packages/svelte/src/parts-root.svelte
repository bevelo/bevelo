<script lang="ts">
  // The composition root for Svelte: it creates the primitive instance,
  // provides it to the parts below, and renders the root part's element with
  // the host's attrs and snippet children inside.
  //
  // Every element is Svelte's, with the primitive's attributes and listeners
  // on it through `partProps` — there is no detached description and no
  // projection. The host's `children` snippet carries the parts: Svelte 5
  // context flows through the render tree, so a part inside the snippet still
  // resolves the instance this root provides. The root part's binding (the
  // DOM effects a primitive declares, such as a sortable's input and
  // measurement) attaches to the element through `bindPartAction`.
  //
  // @experimental — may change in any minor release.
  import { setContext } from "svelte";
  import type { Snippet } from "svelte";
  import type { PrimitiveFactory, PrimitiveOptions } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";

  let {
    factory,
    portalled = false,
    as,
    children,
    ...rest
  }: {
    factory: PrimitiveFactory<PrimitiveOptions, unknown, unknown>;
    portalled?: boolean;
    as?: string;
    children?: Snippet;
    [key: string]: unknown;
  } = $props();

  const optionNames = factory.optionNames.filter((key) => key !== "children");

  // Option props feed the instance; everything else is a host attribute. Both
  // halves read `rest` inside derivations so a prop change reaches both the
  // machine and the element.
  const domProps = $derived.by(() => {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(rest)) {
      if (!optionNames.includes(key)) {
        out[key] = rest[key];
      }
    }
    return out;
  });

  const _uid = $props.id();
  const handle = usePrimitive(factory, () => {
    const out: Record<string, unknown> = {};
    for (const key of optionNames) {
      out[key] = rest[key];
    }
    return out;
  }, _uid);
  setContext(factory, handle);

  const root = $derived.by(() => {
    void handle.revision;
    return handle.part("root");
  });
</script>

{#if portalled}
  {#if children}{@render children()}{/if}
{:else if root}
  <svelte:element
    this={as ?? root.tag}
    use:bindPartAction={{ handle, name: "root", revision: handle.revision }}
    {...partProps(root, domProps)}
  >
    {#if children}{@render children()}{/if}
  </svelte:element>
{/if}
