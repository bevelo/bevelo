<script lang="ts">
  // One part of a Svelte composition surface: the element is the tag the
  // primitive chose for the part (or `as` when the host names one), and its
  // attributes and listeners are the part's own, spread through `partProps`.
  //
  // @experimental — the composition surface follows the primitive.
  import { getContext } from "svelte";
  import type { Snippet } from "svelte";
  import type { PrimitiveFactory, PrimitiveOptions } from "@bevelo/core";
  import { partProps } from "./headless.svelte.js";
  import type { PrimitiveHandle } from "./headless.svelte.js";

  let {
    factory,
    name,
    as,
    index,
    scope,
    children,
    ...rest
  }: {
    factory: PrimitiveFactory<PrimitiveOptions, unknown, unknown>;
    name: string;
    as?: string;
    index?: number;
    scope?: string;
    children?: Snippet;
    [key: string]: unknown;
  } = $props();

  const handle = getContext<PrimitiveHandle | undefined>(
    factory,
  );
  if (handle === undefined) {
    throw new Error(
      `part "${name}": rendered outside its composition root — place it inside the primitive's Root.`,
    );
  }

  const part = $derived.by(() => {
    void handle.revision;
    const address: { index?: number; scope?: string } = {};
    if (typeof index === "number") address.index = index;
    if (typeof scope === "string") address.scope = scope;
    return handle.part(name, Object.keys(address).length === 0 ? undefined : address);
  });
</script>

{#if part}
  <svelte:element this={as ?? part.tag} {...partProps(part, rest)}>
    {#if children}{@render children()}{/if}
  </svelte:element>
{/if}
