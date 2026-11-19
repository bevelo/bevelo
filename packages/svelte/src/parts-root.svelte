<script lang="ts">
  // The composition root for Svelte: it creates the instance, provides it to
  // the parts below, and renders the element the component describes as its
  // root with the host's snippet children inside.
  //
  // The host's element borrows the root's contract — attributes and listeners —
  // through `bindPartProjection`, so a state change reaches it in the same
  // flush the kit's own element sees. The instance's element never enters the
  // document: it stays the detached description the parts resolve against.
  //
  // The host's `children` snippet carries the parts: Svelte 5 context flows
  // through the render tree, so a part inside the snippet still resolves the
  // instance this root provides.
  //
  // @experimental — the composition surface follows the component.
  import { onDestroy, onMount, setContext } from "svelte";
  import type { Snippet } from "svelte";
  import {
    bindPartProjection,
    descriptionOf,
    flush,
    watchParts,
  } from "@ui-kit/core";
  import type { ComponentFactory, Schema } from "./component";

  let {
    factory,
    portalled = false,
    as,
    children,
    ...rest
  }: {
    factory: ComponentFactory<Schema, unknown>;
    portalled?: boolean;
    as?: string;
    children?: Snippet;
    [key: string]: unknown;
  } = $props();

  const schema = factory.props as Schema;
  const propNames = Object.keys(schema).filter((key) => key !== "children");
  const snapshot = (): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const key of propNames) {
      out[key] = rest[key];
    }
    return out;
  };

  // Schema props feed the instance; everything else is a host attribute. The
  // split is derived so a prop change re-renders the element's attrs too.
  const domProps = $derived.by(() => {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(rest)) {
      if (!propNames.includes(key)) {
        out[key] = rest[key];
      }
    }
    return out;
  });

  const instance = factory(snapshot() as never);
  setContext(factory, instance);

  $effect(() => {
    instance.update(snapshot() as never);
    flush();
  });

  let tag = $state(descriptionOf(instance.element)?.tag ?? "div");
  let host = $state<HTMLElement | undefined>(undefined);
  let projection: ReturnType<typeof bindPartProjection> | undefined;

  onMount(() => {
    if (host === undefined) {
      return;
    }
    projection = bindPartProjection(host, {
      resolve: () => descriptionOf(instance.element),
      watch: (sync) =>
        watchParts(instance.element, () => {
          sync();
          tag = projection?.description?.tag ?? "div";
        }),
    });
    tag = projection.description?.tag ?? "div";
  });

  onDestroy(() => {
    projection?.dispose();
    instance.dispose();
  });
</script>

{#if portalled}
  {#if children}{@render children()}{/if}
{:else}
  <svelte:element this={as ?? tag} bind:this={host} {...domProps}>
    {#if children}{@render children()}{/if}
  </svelte:element>
{/if}
