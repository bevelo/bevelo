<script lang="ts">
  // One part of a Svelte composition surface: the element is the tag the
  // primitive chose for the part (or `as` when the host names one), and its
  // attributes and listeners are the part's own, spread through `partProps`,
  // and the part's binding attaches through `bindPartAction`. The `children`
  // snippet receives the part's state, so a host can render content the
  // primitive computes (a sortable's instructions text, for one).
  //
  // @experimental — may change in any minor release.
  import { getContext } from "svelte";
  import type { Snippet } from "svelte";
  import type { PrimitiveFactory, PrimitiveOptions } from "@bevelo/core";
  import { bindPartAction, partProps } from "./headless.svelte.js";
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
    const out: { index?: number; scope?: string } = {};
    if (typeof index === "number") out.index = index;
    if (typeof scope === "string") out.scope = scope;
    return Object.keys(out).length === 0 ? undefined : out;
  });
  const part = $derived.by(() => {
    void handle.revision;
    return handle.part(name, address);
  });
</script>

{#if part}
  <svelte:element
    this={as ?? part.tag}
    use:bindPartAction={{ handle, name, address, revision: handle.revision }}
    {...partProps(part, rest)}
  >
    {#if children}{@render children(part.state as Record<string, unknown>)}{/if}
  </svelte:element>
{/if}
