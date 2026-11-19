<script lang="ts">
  // One part of a Svelte composition surface: the element is the tag the
  // component chose for the part (or `as` when the host names one), and its
  // attributes and listeners are the part's own, projected onto the host
  // element and kept current by `watchParts`.
  //
  // @experimental — the composition surface follows the component.
  import { getContext, onDestroy, onMount } from "svelte";
  import type { Snippet } from "svelte";
  import {
    bindPartProjection,
    descriptionOf,
    partElement,
    watchParts,
  } from "@ui-kit/core";
  import type { ComponentInstance } from "@ui-kit/core";
  import type { ComponentFactory, Schema } from "./component";

  let {
    factory,
    name,
    as,
    children,
    ...rest
  }: {
    factory: ComponentFactory<Schema, unknown>;
    name: string;
    as?: string;
    children?: Snippet;
    [key: string]: unknown;
  } = $props();

  const instance = getContext<ComponentInstance<Schema, unknown> | undefined>(
    factory,
  );
  if (instance === undefined) {
    throw new Error(
      `part "${name}": rendered outside its composition root — place it inside the component's Root.`,
    );
  }
  const root = instance.element;
  const resolve = () => {
    const part = partElement(root, name);
    return part === undefined ? undefined : descriptionOf(part);
  };

  const fallback = "div";
  let tag = $state(resolve()?.tag ?? fallback);
  let host: HTMLElement | undefined;
  let projection: ReturnType<typeof bindPartProjection> | undefined;

  onMount(() => {
    if (host === undefined) {
      return;
    }
    projection = bindPartProjection(host, {
      resolve,
      watch: (sync) =>
        watchParts(root, () => {
          sync();
          tag = projection?.description?.tag ?? fallback;
        }),
    });
    tag = projection.description?.tag ?? fallback;
  });

  onDestroy(() => projection?.dispose());
</script>

<svelte:element this={as ?? tag} bind:this={host} {...rest}>
  {#if children}{@render children()}{/if}
</svelte:element>
