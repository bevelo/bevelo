<script lang="ts">
  // One part of a Svelte composition surface: the element is the tag the
  // primitive chose for the part (or `as` when the host names one), and its
  // attributes and listeners are the part's own, spread through `partProps`,
  // which also attaches the part's binding. The `children`
  // snippet receives the part's state, so a host can render content the
  // primitive computes (a sortable's instructions text, for one).
  //
  // @experimental — may change in any minor release.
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
    itemId,
    scope,
    children,
    ...rest
  }: {
    factory: PrimitiveFactory<PrimitiveOptions, unknown, unknown>;
    name: string;
    as?: string;
    index?: number;
    itemId?: string;
    scope?: string;
    children?: Snippet<[Record<string, unknown>]>;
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

  const address = $derived.by(() => {
    const out: { index?: number; id?: string; scope?: string } = {};
    if (typeof index === "number") out.index = index;
    if (typeof itemId === "string") out.id = itemId;
    if (typeof scope === "string") out.scope = scope;
    return out.index === undefined && out.id === undefined && out.scope === undefined ? undefined : out;
  });
  const part = $derived.by(() => {
    void handle.revision;
    return handle.part(name, address);
  });
</script>

{#if part}
  <svelte:element
    this={as ?? part.tag}
    {...partProps(part, rest)}
  >
    {#if children}{@render children(part.state as Record<string, unknown>)}{/if}
  </svelte:element>
{/if}
